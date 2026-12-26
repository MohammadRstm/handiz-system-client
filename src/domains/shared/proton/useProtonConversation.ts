import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useRef } from "react";
import { toApiError } from "@/api/errors";
import { onSessionReset } from "@/app/session/sessionReset";
import {
    fetchProtonChat, useReadMyProtonActions, useRefreshAfterDecision, useRefreshChats, useRefreshFollowUps, useRefreshMemoryFile, writeOutVoiceNote, type AskBody, type ProtonChoice, type ProtonDecided, type ProtonQuickReplyOption,
} from "./protonApi";
import { cardState, chatOf, emptyChat, endedLine, mayHaveChanged, type ProtonTurn } from "./protonChat";
import { parseBlocks } from "./protonFigures";
import type { EvidencePlace, OpenedPage, ProtonEvidence } from "./guidance/guidance";
import { useGuidance } from "./guidance/useGuidance";
import { changesSince } from "./protonLost";
import { answered, answering, asking, celebrate, changeChat, chatShown, currentChat, failed, heard, openedFromChat, protonSession, stopped, useProton, wrote } from "./protonStore";
import { streamQuestion } from "./protonStream";
import { startVoice, tellVoiceAnswer, type VoiceAnswer } from "./protonVoice";
import { useRunProtonCommands } from "./uiCommands";
import { useProtonPageContext } from "./useProtonPageContext";

type Ask = Omit<AskBody, "conversationId" | "page">;

const ROLLED_OVER = "Our chat was getting long, so I kept a short summary of it and carried on.";
const STOPPED = "Stopped. That answer wasn't kept.";

export type ProtonConversation = ReturnType<typeof useProtonConversation>;

/**
 * Asking Proton, from wherever the person is, with the answer arriving as it is written. It runs in the host that is
 * always mounted, so an answer that comes back after the panel was closed (or while the person moved to another
 * page) still lands in the chat. Stop ends it: the API then keeps nothing of it but a change it had already begun.
 */
export function useProtonConversation() {
    const queryClient = useQueryClient();
    const refreshChats = useRefreshChats();
    const refreshAfterDecision = useRefreshAfterDecision();
    const readActions = useReadMyProtonActions();
    const refreshMemoryFile = useRefreshMemoryFile();
    const refreshFollowUps = useRefreshFollowUps();
    const page = useProtonPageContext();
    const run = useRunProtonCommands();
    const guidance = useGuidance(run);
    const { chat, askedAt } = useProton();
    const running = useRef<AbortController | null>(null);
    const settled = useRef<Promise<unknown>>(Promise.resolve());
    // a voice conversation asks long after the render that started it: it reads the page and the runner as they are now
    const latest = useRef({ page, run, guidance });
    useLayoutEffect(() => { latest.current = { page, run, guidance }; });

    // Signing out, or another account signing in in another tab, ends the question running: its answer belongs to the
    // person who asked, never to whoever comes next. So does the host going away.
    useEffect(() => {
        const unsubscribe = onSessionReset(() => running.current?.abort());
        return () => {
            unsubscribe();
            running.current?.abort();
        };
    }, []);

    const add = (...turns: ProtonTurn[]) => changeChat((c) => ({ ...c, turns: [...c.turns, ...turns] }));

    /**
     * The answer was stopped or lost, but a change it had begun runs to its end: what became of it is said from the
     * API's record. Nothing is added when there was none.
     */
    const tellWhatWasDone = async (askedAt: number, asker: ReturnType<typeof protonSession>) => {
        const made = await changesSince(askedAt, readActions, () => protonSession() === asker);
        const shown = currentChat().actions;
        // a card the person pressed meanwhile says it itself
        const untold = made.filter((a) => (shown[a.id]?.kind ?? "open") === "open");
        if (untold.length === 0 || protonSession() !== asker) return;
        const ends = untold.map((a) => ({ id: a.id, title: a.title, state: cardState({ ...a, message: a.errorMessage }) }));
        changeChat((c) => ({ ...c, actions: { ...c.actions, ...Object.fromEntries(ends.map((e) => [e.id, e.state])) } }));
        add({ from: "note", text: `What became of the changes in that question. ${ends.map((e) => endedLine(e.title, e.state)).join(" ")}` });
        refreshAfterDecision(ends.some((e) => mayHaveChanged(e.state)));
    };

    const send = async (conversationId: string | null, body: Ask, retried = false): Promise<VoiceAnswer> => {
        asking();
        const sentAt = Date.now();
        const controller = new AbortController();
        running.current = controller;
        const asker = protonSession();
        // a fill that waits for its form, or a part looked for on a page, says later what became of it, in this person's chat only
        const report = (message: string) => {
            if (protonSession() === asker) add({ from: "note", text: message });
        };
        // the page the answer explains opens while it is written, once an answer, when that takes nothing from the person
        let shown: { evidence: ProtonEvidence; opened: OpenedPage } | null = null;
        const guide = (given: ProtonEvidence | null | undefined) => {
            const evidence = latest.current.guidance.openable(given);
            if (shown || !evidence?.main || controller.signal.aborted || protonSession() !== asker) return evidence;
            const opened = latest.current.guidance.guide(evidence.main, sentAt, report);
            if (opened) shown = { evidence, opened };
            return evidence;
        };
        try {
            const reply = await streamQuestion({ conversationId, page: latest.current.page, ...body }, { onStatus: heard, onDelta: wrote, onEvidence: guide }, controller.signal);
            // asked by someone who has since signed out: nothing of it reaches the chat, the page or the cache
            if (protonSession() !== asker) return { kind: "replaced" };
            queryClient.setQueryData(["proton", "usage"], reply.usage);
            const did = latest.current.run(reply.uiCommands, report);
            // an API from before answers pointed at pages sends none
            const evidence = guide((reply as Partial<typeof reply>).evidence);
            const placed = shown as { evidence: ProtonEvidence; opened: OpenedPage } | null;
            // What the person's own words settled while this was answered: a card they said yes or no to changes
            // where it stands, and a small change done at once is shown under this answer, already finished. An
            // API from before this existed sends none.
            const decided: ProtonDecided[] = (reply as Partial<typeof reply>).decided ?? [];
            // what Proton noted about the person for later, or removed: shown under this answer, where a save can be taken back
            const memory = (reply as Partial<typeof reply>).memory ?? [];
            // what Proton started keeping track of for the person, or changed or closed: shown under this answer
            const commitments = (reply as Partial<typeof reply>).commitments ?? [];
            changeChat((c) => ({
                ...c,
                conversationId: reply.conversationId,
                actions: { ...c.actions, ...Object.fromEntries(decided.map((d) => [d.action.id, cardState(d)])) },
                turns: [
                    ...c.turns,
                    ...(reply.rolledOver ? [{ from: "note", text: ROLLED_OVER } as const] : []),
                    {
                        from: "proton", text: reply.reply, refs: reply.refs, sources: reply.sources,
                        cards: [...decided.filter((d) => d.atOnce).map((d) => d.action), ...reply.pendingActions],
                        choices: reply.choices, quickReplies: reply.quickReplies, suggestions: reply.suggestions, did, blocks: parseBlocks(reply.blocks),
                        evidence: placed ? { ...placed.evidence, opened: placed.opened } : evidence && { ...evidence, opened: null },
                        memory, commitments, ...answering(),
                    },
                ],
            }));
            if (memory.length > 0) refreshMemoryFile();
            if (commitments.length > 0 || decided.some((d) => d.status === "scheduled")) refreshFollowUps();
            if (decided.length > 0) {
                refreshAfterDecision(decided.some((d) => mayHaveChanged(cardState(d))));
                if (decided.some((d) => d.status === "succeeded")) celebrate();
            }

            answered(reply.reply, did?.startsWith("Opened ") === true);
            // the answer was saved with the chat: the list of chats shows it
            refreshChats();
            return { kind: "answer", reply, opened: placed?.evidence.main?.opens.label };
        } catch (error) {
            if (protonSession() !== asker) return { kind: "replaced" };
            if (controller.signal.aborted) {
                stopped();
                add({ from: "note", text: STOPPED });
                void tellWhatWasDone(sentAt, asker);
                return { kind: "replaced" };
            }

            const failure = toApiError(error);
            // a spoken question belongs to its voice session's conversation: it isn't asked again in a new one
            if (failure.code !== "proton_conversation_ended" || conversationId == null || body.voice) {
                failed();
                add({ from: "error", text: failure.message });
                if (failure.isNetwork) void tellWhatWasDone(sentAt, asker);
                return { kind: "failed", message: failure.message, code: failure.code };
            }

            // The server no longer has the chat: carry on in a new one. A typed question is simply asked again
            // there; a button belonged to the old chat, so the person asks again in their own words.
            changeChat((c) => ({ ...c, conversationId: null }));
            add({ from: "note", text: body.text && !retried ? failure.message : `${failure.message} Could you ask that again?` });
            if (body.text && !retried) return await send(null, { text: body.text, voiceNote: body.voiceNote }, true);
            failed();
            return { kind: "failed", message: failure.message, code: failure.code };
        } finally {
            if (running.current === controller) running.current = null;
        }
    };

    const settleEvidence = (turn: number, opened: OpenedPage | null) => changeChat((c) => ({
        ...c, turns: c.turns.map((t, i) => (i === turn && t.from === "proton" && t.evidence ? { ...t, evidence: { ...t.evidence, opened } } : t)),
    }));

    const pending = askedAt != null;
    const submit = (shown: string, body: Ask) => {
        if (pending || chat.locked) return;
        add({ from: "you", text: shown });
        const answer = send(chat.conversationId, body);
        settled.current = answer;
        // in a voice conversation, an answer to a button or a typed question is said aloud as well
        void answer.then((a) => tellVoiceAnswer(`The person ${body.text != null ? "typed" : "picked"} on screen: "${shown}". Proton answered on screen.`, a));
    };

    /**
     * A question the person said: it goes to the chat like a typed one. Said while an answer is still coming, it
     * replaces that answer (the person corrected or moved on), the same as pressing Stop.
     */
    const say = async (text: string, voice: { sessionId: string; delegationId: string }): Promise<VoiceAnswer> => {
        if (running.current) {
            running.current.abort();
            await settled.current;
        }

        add({ from: "you", text, said: true });
        const answer = send(currentChat().conversationId, { text, voice });
        settled.current = answer;
        return answer;
    };

    /**
     * A recorded voice note: written out in words, then asked in the chat like a typed question. It rejects with the
     * API's error when it couldn't be written out, so the person can send the same recording again.
     */
    const voiceNote = async (recording: Blob): Promise<void> => {
        const asker = protonSession();
        let text: string;
        try {
            text = await writeOutVoiceNote(recording);
        } catch (error) {
            if (chatShown() || protonSession() !== asker) throw error;
            // the panel was closed meanwhile, and the recording went with it: the chat says why nothing was asked
            failed();
            add({ from: "error", text: toApiError(error).message });
            return;
        }

        // something else may have been asked meanwhile, with a button or in the panel opened again: it is answered first
        if (running.current) await settled.current;
        if (protonSession() !== asker || currentChat().locked) return;
        add({ from: "you", text, said: true });
        settled.current = send(currentChat().conversationId, { text, voiceNote: true });
    };

    return {
        pending,
        voiceNote,
        question: (text: string) => submit(text, { text }),
        // a button sends only what it is; the API checks it was offered and writes the question itself
        pick: (choice: ProtonChoice) => submit(choice.label, { choice: { type: choice.type, id: choice.id } }),
        reply: (option: ProtonQuickReplyOption) => submit(option.label, { reply: option.reply }),
        suggest: (suggestion: string, index: number) => submit(suggestion, { suggestion: index }),
        stop: () => running.current?.abort(),
        /** Opens a page an answer points at, from its button: `main` when it is the answer's main one. */
        show: (turn: number, place: EvidencePlace, main: boolean) => {
            const opened = guidance.open(place, (message) => add({ from: "note", text: message }));
            if (!opened) return;
            if (main) settleEvidence(turn, opened);
            openedFromChat();
        },
        /** Back to where the person was before an answer's page opened. */
        back: (turn: number, from: NonNullable<OpenedPage["from"]>) => {
            settleEvidence(turn, null);
            guidance.back(from);
        },
        talk: () => startVoice({
            conversationId: currentChat().conversationId,
            ask: say,
            onConversation: (conversationId) => changeChat((c) => (c.conversationId === conversationId ? c : { ...c, conversationId })),
        }),
        // a new chat; the one before stays among the saved chats
        startOver: () => {
            running.current?.abort();
            changeChat(() => emptyChat);
        },
        /** Shows a saved chat, to read and carry on. Rejects with the API's error when it can't be read. */
        open: async (id: string) => {
            if (currentChat().conversationId === id) return;
            const opener = protonSession();
            const saved = await fetchProtonChat(id);
            if (protonSession() !== opener) return;
            running.current?.abort();
            changeChat(() => chatOf(saved));
        },
    };
}
