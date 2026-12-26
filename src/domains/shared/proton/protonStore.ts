import { useSyncExternalStore } from "react";
import { onSessionReset } from "@/app/session/sessionReset";
import { setAssistantOpen } from "@/shared/components/Overlays/assistantLayer";
import type { BlobSide } from "./blob/blobPosition";
import { emptyChat, loadChat, saveChat, type ProtonChat } from "./protonChat";
import { plainText } from "./protonText";
import type { OrbSignal } from "./orb/orbLook";

/*
 * Proton lives outside any one page: this holds the chat, whether the panel is open, the answer being written, and
 * what the blob is doing, and <ProtonHost /> shows it. A reply that arrives after the panel was closed lands here,
 * and the blob says so.
 */

export type ProtonState = {
    userId: number | null;
    chat: ProtonChat;
    open: boolean;
    /** When the question being answered was sent. */
    askedAt: number | null;
    /** What Proton is doing for it, in the server's words ("Comparing the hours…"). */
    status: string | null;
    /** The tools it has used so far, by their names on screen, each once. */
    tools: string[];
    /** The one of them at work now. */
    tool: string | null;
    /** The answer as it is being written, by the model call writing it: a later call's text replaces an earlier one's. */
    draft: { trip: number; text: string } | null;
    /** The blob talks while text is arriving, and a moment after. */
    talkingUntil: number;
    /** How loudly: more text in one go, a bigger breath. */
    voice: number;
    /** The newest reply, read out to screen readers once it is in. */
    announce: string | null;
    errorUntil: number;
    happyUntil: number;
    /** Replies that arrived while the panel was closed. */
    unseen: number;
    /** The start of the newest unseen reply, shown beside the closed blob for a moment. */
    peek: string | null;
    /** How many replies opened a page: on a phone the sheet folds down after one, to show the page. */
    navigations: number;
    /** The Proton page is showing the chat: the panel and blob step aside, and replies are seen there. */
    onPage: boolean;
    /** The person is recording a voice note: the orb listens, and "Hey Proton" doesn't. */
    recording: boolean;
    /** Where the panel stepped to, off the part of the page it pointed at; null where the person has it. */
    aside: PanelAside | null;
};

/** The other side of the window, or under the part it pointed at: from `top` down to the foot of the window. */
export type PanelAside = { side: BlobSide } | { top: number };

const ERROR_MS = 3_000;
const HAPPY_MS = 2_500;
/** A pause in the text longer than this, and the blob stops talking. */
const TALK_TAIL_MS = 450;
const PEEK_LENGTH = 90;
const WRITING = "Writing the answer…";

const initial: ProtonState = {
    userId: null, chat: emptyChat, open: false, askedAt: null, status: null, tools: [], tool: null, draft: null, talkingUntil: 0, voice: 0, announce: null,
    errorUntil: 0, happyUntil: 0, unseen: 0, peek: null, navigations: 0, onPage: false, recording: false, aside: null,
};

let state = initial;
const listeners = new Set<() => void>();

function set(next: Partial<ProtonState>) {
    const chatChanged = next.chat !== undefined && next.chat !== state.chat;
    state = { ...state, ...next };
    if (chatChanged && state.userId != null) saveChat(state.userId, state.chat);
    if (next.open !== undefined) setAssistantOpen(state.open);
    listeners.forEach((l) => l());
}

export function useProton(): ProtonState {
    return useSyncExternalStore(
        (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        () => state,
    );
}

/** The chat belongs to the person signed in: someone else starts from their own. */
export function startFor(userId: number) {
    if (state.userId === userId) return;
    state = { ...initial, userId, chat: loadChat(userId) };
    setAssistantOpen(false);
    listeners.forEach((l) => l());
}

export const openProton = () => set({ open: true, unseen: 0, peek: null });
export const closeProton = () => set({ open: false, aside: null });
export const toggleProton = () => (state.open ? closeProton() : openProton());

export const changeChat = (update: (chat: ProtonChat) => ProtonChat) => set({ chat: update(state.chat) });

/** The Proton page shows the chat (or stops): while it does, the panel is closed and nothing waits unseen. */
export const showingPage = (onPage: boolean) => set(onPage ? { onPage, open: false, unseen: 0, peek: null } : { onPage });

export const recordingNote = (recording: boolean) => set({ recording });

/** The chat is on screen, in the panel or on the Proton page. */
export const chatShown = () => state.open || state.onPage;

/** The chat is beside a page of the app, so both are seen. */
export const panelOpen = () => state.open && !state.onPage;

export const stepAside = (aside: PanelAside | null) => set({ aside });

/** The person opened a page from an answer: the chat goes with them, folded on a phone, to show it. */
export const openedFromChat = () => set({ open: true, unseen: 0, peek: null, navigations: state.navigations + 1 });

/** The chat as it is now, for work that outlives a render (a voice conversation). */
export const currentChat = () => state.chat;

/** No question is being answered, or a new one just started: nothing is being done or written yet. */
const idle = { askedAt: null, status: null, tools: [], tool: null, draft: null };

/** A panel under a part of the page is only for the answer about it: a new question gives it its own height back. */
export const asking = () => set({ ...idle, askedAt: Date.now(), aside: state.aside && "top" in state.aside ? null : state.aside });

/** What Proton does now, and the tool it does it with, when the server names one. */
export const heard = (status: string, tool: string | null = null) =>
    set({ status, tool, tools: tool && !state.tools.includes(tool) ? [...state.tools, tool] : state.tools });

/** The question being answered: when it was asked, and the tools used for it so far. */
export const answering = () => ({ askedAt: state.askedAt, tools: state.tools });

/** A piece of the answer arrived: the blob talks, a little louder for a bigger piece. */
export function wrote(trip: number, text: string) {
    const draft = state.draft?.trip === trip ? { trip, text: state.draft.text + text } : { trip, text };
    set({ draft, status: WRITING, tool: null, talkingUntil: Date.now() + TALK_TAIL_MS, voice: Math.min(1, Math.max(0.3, text.length / 24)) });
}

/** The reply is in: if nobody is looking (neither the panel nor the Proton page), it waits as unseen. */
export function answered(answer: string, navigated: boolean) {
    const seen = chatShown();
    // the preview and the announcement are plain text: the answer's markdown is drawn only in the chat
    const text = plainText(answer);
    const line = text.replace(/\s+/g, " ");
    set({
        ...idle,
        announce: text,
        talkingUntil: Date.now() + TALK_TAIL_MS,
        navigations: state.navigations + (navigated ? 1 : 0),
        unseen: seen ? 0 : state.unseen + 1,
        peek: seen ? null : line.length > PEEK_LENGTH ? `${line.slice(0, PEEK_LENGTH).trimEnd()}…` : line,
    });
}

export const failed = () => set({ ...idle, errorUntil: Date.now() + ERROR_MS });

/** The person stopped the answer: nothing of it is kept. */
export const stopped = () => set({ ...idle, talkingUntil: 0 });

/*
 * How loudly the voice model speaks, read by the blob's animation each frame. Kept out of the store's state: it
 * changes every frame while the voice speaks, and nothing on screen but the blob's mouth depends on it.
 */
let speech: { until: number; level: number; bands: OrbSignal["bands"] } = { until: 0, level: 0, bands: null };

/**
 * The voice model is speaking this loudly: the blob's mouth follows it, without re-rendering anything. `bands` are
 * the voice's low, middle and high parts (0–1), which the orb turns into waves round its ring.
 */
export const spoke = (level: number, bands?: OrbSignal["bands"]) => {
    speech = { until: Date.now() + 150, level: Math.min(1, Math.max(0.3, level)), bands: bands ?? null };
};

/** How loudly the person speaks into the microphone in a voice conversation, read by the orb each frame. */
let hearing = { until: 0, level: 0 };

/** The person is speaking this loudly (0–1): the orb leans in while it listens. */
export const personSpoke = (level: number) => {
    hearing = { until: Date.now() + 150, level: Math.min(1, Math.max(0, level)) };
};

/** A confirmed change went through. */
export const celebrate = () => set({ happyUntil: Date.now() + HAPPY_MS });

export const dismissPeek = () => set({ peek: null });

/** How loudly the blob talks at `now`, read by its animation each frame: the voice speaking, or text arriving. */
export const voiceAt = (now: number) => (now < speech.until ? speech.level : now < state.talkingUntil ? state.voice : 0);

/** What the orb hears and says at `now`: Proton's voice (and its bands, when real audio plays) and the person's. */
export const orbSignalAt = (now: number): OrbSignal => ({
    speak: voiceAt(now),
    bands: now < speech.until ? speech.bands : null,
    hear: now < hearing.until ? hearing.level : 0,
});

/*
 * Which person's Proton this is: it moves on whenever the session is reset (sign-out, or another account signing in
 * in another tab). An answer that arrives for an earlier one is dropped: it belongs to the person who asked.
 */
let session = 0;

export const protonSession = () => session;

/** The chat goes with the person. */
export function resetProton() {
    session += 1;
    state = { ...initial };
    setAssistantOpen(false);
    listeners.forEach((l) => l());
}

onSessionReset(resetProton);
