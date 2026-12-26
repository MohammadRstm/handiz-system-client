import { onSessionReset } from "@/app/session/sessionReset";
import type { ApiError } from "@/api/errors";
import type { ProtonActionSummary, ProtonChoice, ProtonCommitmentChange, ProtonDecided, ProtonMemoryChange, ProtonPendingAction, ProtonQuickReplyOption, ProtonRef, ProtonSavedChat, ProtonSource } from "./protonApi";
import type { TurnEvidence } from "./guidance/guidance";
import type { ProtonUiCommand } from "./uiCommands";
import { parseBlocks, type ProtonBlock } from "./protonFigures";

/** Where a proposed change stands in the chat. Only "open" can still be confirmed. */
export type ActionState =
    /** `message`: why it is still open after the person answered it. */
    | { kind: "open"; message?: string }
    /** `opens`: where the change's result shows, which the app opened as it was done and the card can open again. */
    | { kind: "done"; message: string; opens?: ProtonUiCommand }
    /** Confirmed for a later time: nothing is changed until then. */
    | { kind: "scheduled"; message: string }
    | { kind: "cancelled" }
    | { kind: "failed"; message: string }
    /** One part of it was made and the rest was refused. */
    | { kind: "partly"; message: string }
    /** It may or may not have gone through: only the person can check. */
    | { kind: "uncertain"; message: string }
    /** Confirmed, and still being carried out: the card asks the API until it ends. */
    | { kind: "running" }
    /** Brought back after a reload: the card asks the API what became of it, and stays closed until it knows. */
    | { kind: "closed" }
    | { kind: "replaced" }
    | { kind: "expired" };

export type ProtonTurn =
    /** `said`: written out from the person's voice, so a word in it may be misheard. */
    | { from: "you"; text: string; said?: boolean }
    | {
        from: "proton";
        text: string;
        refs: ProtonRef[];
        sources: ProtonSource[];
        /** The changes of this reply: those done at once (shown finished), then those waiting for the person's yes. */
        cards: ProtonPendingAction[];
        /** Options to pick from; only the newest reply's can still be picked, and so for the replies below. */
        choices: ProtonChoice[];
        quickReplies: ProtonQuickReplyOption[];
        suggestions: string[];
        /** What the app did for this reply ("Opened Villa Mounir."), if anything. */
        did: string | null;
        /** Where its figures show in the app, and what became of its main page. A saved chat has none. */
        evidence?: TurnEvidence | null;
        /** Charts, tables and headline figures shown under the answer. */
        blocks: ProtonBlock[];
        /** What Proton saved to or removed from its memory of the person with this reply. A chat kept from before has none. */
        memory?: ProtonMemoryChange[];
        /** What Proton started keeping track of, changed or closed for the person with this reply. A saved chat has none. */
        commitments?: ProtonCommitmentChange[];
        /** The tools Proton used for it, by their names on screen. A saved chat has none. */
        tools?: string[];
        /** When its question was asked: the same answer from its first word to its last. A saved chat has none. */
        askedAt?: number | null;
    }
    /** A quiet line from the app about the chat itself (a fresh start, a summary). */
    | { from: "note"; text: string }
    | { from: "error"; text: string };

/** The chat, kept in protonStore so closing the panel or changing page doesn't lose it. */
export type ProtonChat = {
    conversationId: string | null;
    turns: ProtonTurn[];
    actions: Record<string, ActionState>;
    /** A saved chat that can't be carried on (its owner's access changed since), and why: it is read, not continued. */
    locked?: string | null;
};

export const emptyChat: ProtonChat = { conversationId: null, turns: [], actions: {}, locked: null };

const MAY_HAVE_GONE = "This may or may not have gone through. Check before you ask again.";

/** What the API's record says became of a proposal: the same words wherever it is read. */
export function cardState({ status, outcome, message, opens }: Pick<ProtonDecided, "status" | "outcome" | "opens"> & { message: string | null }): ActionState {
    if (outcome === "partly_done") return { kind: "partly", message: message ?? "Only a part of it was done." };
    if (outcome === "uncertain") return { kind: "uncertain", message: message ?? MAY_HAVE_GONE };
    switch (status) {
        case "pending": return { kind: "open" };
        case "executing": return { kind: "running" };
        case "succeeded": return opens ? { kind: "done", message: message ?? "Done.", opens } : { kind: "done", message: message ?? "Done." };
        case "scheduled": return { kind: "scheduled", message: message ?? "Scheduled. I'll do it then and tell you how it went." };
        case "failed": return { kind: "failed", message: message ?? "It couldn't be done." };
        case "cancelled": return { kind: "cancelled" };
        case "superseded": return { kind: "replaced" };
        case "expired": return { kind: "expired" };
        default: return { kind: "closed" };
    }
}

/** It changed something, or may have: what the app shows is read again. */
export const mayHaveChanged = (state: ActionState) => state.kind === "done" || state.kind === "partly" || state.kind === "uncertain";

/**
 * What a card shows when its Confirm or Cancel came back as an error. The error alone never says that nothing
 * happened: a dropped connection loses the answer, not the change. So `known`, the API's record of it, decides.
 */
export function stateAfterError(error: ApiError, known: ProtonActionSummary | undefined): ActionState {
    const unanswered = error.isNetwork || error.status >= 500;
    const state = known && cardState({ ...known, message: known.errorMessage });
    if (state && (mayHaveChanged(state) || ["scheduled", "running", "cancelled"].includes(state.kind))) return state;
    if (state && unanswered) return state.kind === "open" ? { kind: "open", message: "That didn't get through, so nothing was changed. You can answer again." } : state;
    if (error.code === "proton_action_uncertain") return { kind: "uncertain", message: error.message };
    if (unanswered) return { kind: "uncertain", message: `I lost the connection. ${MAY_HAVE_GONE}` };
    return { kind: "failed", message: error.message };
}

const ENDS: Partial<Record<ActionState["kind"], string>> = {
    done: "Done", partly: "Partly done", uncertain: "May or may not have been done", failed: "Not done", scheduled: "Scheduled", running: "Still being carried out",
};

/** One change and what became of it, in a line. Null for a card nothing was done about. */
export function endedLine(title: string, state: ActionState): string | null {
    const end = ENDS[state.kind];
    if (!end) return null;
    const detail = state.kind !== "done" && "message" in state ? state.message : null;
    return detail ? `${end}: ${title}. ${detail}` : `${end}: ${title}.`;
}

/** A saved chat as the panel shows one: its messages as turns, and what became of each card. */
export function chatOf(saved: ProtonSavedChat): ProtonChat {
    const actions: Record<string, ActionState> = {};
    const turns = saved.messages.map((m): ProtonTurn => {
        if (m.role === "user") return { from: "you", text: m.text, said: m.origin === "spoken" };
        for (const { card, status, outcome, message } of m.cards) {
            actions[card.id] = status === "pending" && !saved.canContinue ? { kind: "closed" } : cardState({ status, outcome, message });
        }
        return {
            from: "proton", text: m.text, refs: m.refs, sources: m.sources, cards: m.cards.map((c) => c.card),
            choices: [], quickReplies: [], suggestions: [], did: null, blocks: parseBlocks(m.blocks),
            // an API from before the memory file sends none
            memory: (m as Partial<typeof m>).memory ?? [],
        };
    });
    const locked = saved.hidden ?? (saved.canContinue ? null : "Your access changed since this chat, so it can't be carried on. Start a new chat to ask more.");
    return { conversationId: saved.id, turns, actions, locked };
}

/** The cards of the newest reply that proposed any. */
export function newestCards(chat: ProtonChat): ProtonPendingAction[] {
    const turn = chat.turns.findLast((t) => t.from === "proton" && t.cards.length > 0);
    return turn?.from === "proton" ? turn.cards : [];
}

/*
 * The visible chat survives a reload of the tab: it is kept in sessionStorage (this tab only) under the person's id,
 * and dropped when they sign out, their session ends, or someone else signs in. The server keeps the conversation
 * itself; when it no longer has it, the next question starts a new one.
 */
const PREFIX = "proton:chat:";

const keyOf = (userId: number) => `${PREFIX}${userId}`;

/** The person's chat as this tab last showed it. Cards that were still open come back closed until the API says otherwise. */
export function loadChat(userId: number): ProtonChat {
    try {
        const raw = sessionStorage.getItem(keyOf(userId));
        if (!raw) return emptyChat;
        const stored = JSON.parse(raw) as ProtonChat & { userId?: number };
        if (stored.userId !== userId || !Array.isArray(stored.turns)) return emptyChat;
        const actions = { ...stored.actions };
        // a chat kept before a reply could carry several cards had one "action"; blocks are checked again, as on arrival
        const turns = stored.turns.map((turn): ProtonTurn => {
            if (turn.from !== "proton") return turn;
            const { action } = turn as unknown as { action?: ProtonPendingAction | null };
            const cards = Array.isArray(turn.cards) ? turn.cards : action ? [action] : [];
            return { ...turn, cards, blocks: parseBlocks((turn as { blocks?: unknown }).blocks) };
        });
        for (const turn of turns) {
            if (turn.from !== "proton") continue;
            for (const card of turn.cards) {
                if ((actions[card.id]?.kind ?? "open") === "open") actions[card.id] = { kind: "closed" };
            }
        }
        return { conversationId: stored.conversationId, turns, actions, locked: stored.locked ?? null };
    } catch {
        return emptyChat;
    }
}

export function saveChat(userId: number, chat: ProtonChat) {
    try {
        if (chat.turns.length === 0) sessionStorage.removeItem(keyOf(userId));
        else sessionStorage.setItem(keyOf(userId), JSON.stringify({ ...chat, userId }));
    } catch {
        // storage full or blocked: the chat still works, it just won't survive a reload
    }
}

export function clearChats() {
    try {
        for (const key of Object.keys(sessionStorage)) {
            if (key.startsWith(PREFIX)) sessionStorage.removeItem(key);
        }
    } catch {
        // nothing stored, nothing to clear
    }
}

onSessionReset(clearChats);
