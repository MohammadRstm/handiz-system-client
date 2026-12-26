import { afterEach, describe, expect, it } from "vitest";
import { resetSessionState } from "@/app/session/sessionReset";
import type { ProtonSavedChat } from "./protonApi";
import { ApiError } from "@/api/errors";
import type { ProtonActionSummary } from "./protonApi";
import { cardState, chatOf, clearChats, emptyChat, endedLine, loadChat, saveChat, stateAfterError, type ProtonChat } from "./protonChat";

const action = {
    id: "a1", tool: "propose_change_project_status", risk: "medium" as const, expiresAt: "2099-01-01T00:00:00Z",
    target: null,
    preview: { title: "Put Alpha on hold", changes: [], note: null, opensAfter: null, confirm: "standard" as const, phrase: null, area: null, irreversible: false, reach: null },
};

const chat: ProtonChat = {
    conversationId: "c1",
    turns: [
        { from: "you", text: "Put Alpha on hold" },
        { from: "proton", text: "Confirm it on the card.", refs: [], sources: [], cards: [action], choices: [], quickReplies: [], suggestions: [], did: null, blocks: [] },
    ],
    actions: {},
};

// the chat is kept in session storage: each test starts in a fresh tab
afterEach(() => sessionStorage.clear());

describe("what became of a card answered in words or done at once", () => {
    const clients = { type: "open_page" as const, label: "Clients", page: "clients" as const, domain: "design" };

    it("keeps where its result shows, so the finished card can open it again", () => {
        const decided = { action, status: "succeeded" as const, outcome: "done" as const, message: "Acme is now a client.", atOnce: false };
        expect(cardState({ ...decided, opens: clients as never })).toEqual({ kind: "done", message: "Acme is now a client.", opens: clients });
        // nothing to open: the user asked to stay where they were, or an API from before this sends none
        expect(cardState({ ...decided, opens: null })).toEqual({ kind: "done", message: "Acme is now a client." });
        expect(cardState(decided)).toEqual({ kind: "done", message: "Acme is now a client." });
    });

    it("opens nothing for a change scheduled for later or one that failed", () => {
        const decided = { action, message: "Not now.", atOnce: false, opens: clients as never };
        expect(cardState({ ...decided, status: "scheduled", outcome: "scheduled" })).toEqual({ kind: "scheduled", message: "Not now." });
        expect(cardState({ ...decided, status: "failed", outcome: "not_done" })).toEqual({ kind: "failed", message: "Not now." });
    });
});

describe("what a card says when its answer was an error", () => {
    const record = (status: ProtonActionSummary["status"], outcome: ProtonActionSummary["outcome"], errorMessage: string | null = null): ProtonActionSummary => ({
        id: "a1", tool: "propose_change_project_status", title: "Put Alpha on hold", status, outcome, errorMessage,
        createdAt: "2026-12-25T09:00:00Z", decidedAt: null, resultType: null, resultId: null, who: null,
    });
    const dropped = new ApiError(0, {});
    const refused = new ApiError(422, { code: "profit_floor", message: "This would leave no profit." });

    it("goes by the API's record, never by the error alone", () => {
        expect(stateAfterError(dropped, record("succeeded", "done"))).toEqual({ kind: "done", message: "Done." });
        expect(stateAfterError(dropped, record("executing", "running"))).toEqual({ kind: "running" });
        expect(stateAfterError(dropped, record("failed", "not_done", "It is already on hold."))).toEqual({ kind: "failed", message: "It is already on hold." });
        expect(stateAfterError(refused, record("failed", "partly_done", "The VO was made. This would leave no profit.")))
            .toEqual({ kind: "partly", message: "The VO was made. This would leave no profit." });
        expect(stateAfterError(new ApiError(409, { code: "proton_action_not_pending" }), record("succeeded", "done")).kind).toBe("done");
        expect(stateAfterError(refused, record("failed", "not_done", "This would leave no profit."))).toEqual({ kind: "failed", message: "This would leave no profit." });
    });

    it("stays open when the answer never reached the API", () => {
        expect(stateAfterError(dropped, record("pending", "waiting"))).toMatchObject({ kind: "open", message: expect.stringContaining("nothing was changed") });
    });

    it("says it doesn't know when neither the answer nor the record can be read", () => {
        expect(stateAfterError(dropped, undefined)).toMatchObject({ kind: "uncertain", message: expect.stringContaining("may or may not have gone through") });
        expect(stateAfterError(new ApiError(409, { code: "proton_action_uncertain", message: "It may have been saved." }), undefined))
            .toEqual({ kind: "uncertain", message: "It may have been saved." });
        expect(stateAfterError(refused, undefined)).toEqual({ kind: "failed", message: "This would leave no profit." });
    });

    it("puts each end in a line, and says nothing of a card nobody answered", () => {
        expect(endedLine("Put Alpha on hold", { kind: "done", message: "Alpha is on hold." })).toBe("Done: Put Alpha on hold.");
        expect(endedLine("Put Alpha on hold", { kind: "uncertain", message: "Check first." })).toBe("May or may not have been done: Put Alpha on hold. Check first.");
        expect(endedLine("Put Alpha on hold", { kind: "running" })).toBe("Still being carried out: Put Alpha on hold.");
        expect(endedLine("Put Alpha on hold", { kind: "open" })).toBeNull();
    });
});

describe("Proton's kept chat", () => {
    it("comes back for the same person only, with cards that were still open closed", () => {
        saveChat(2, chat);

        const back = loadChat(2);
        expect(back.turns).toEqual(chat.turns);
        expect(back.conversationId).toBe("c1");
        expect(back.actions).toEqual({ a1: { kind: "closed" } });
        expect(loadChat(3)).toEqual(emptyChat);
    });

    it("shows what Proton saved to its memory in a chat opened again, and nothing for one from before the memory file", () => {
        const saved = { kind: "saved" as const, noteId: "k7x2", text: "Works from the site office on Tuesdays.", replaced: [] };
        const message = { seq: 2, role: "proton" as const, origin: null, text: "Noted.", refs: [], sources: [], cards: [], blocks: [], createdAt: "2026-12-14T09:00:00Z" };
        const stored = (memory?: (typeof saved)[]) => ({
            id: "c1", title: "Where I work", createdAt: "2026-12-14T09:00:00Z", updatedAt: "2026-12-14T09:00:00Z", canContinue: true, hidden: null,
            messages: [memory ? { ...message, memory } : message],
        }) as unknown as ProtonSavedChat;

        expect(chatOf(stored([saved])).turns[0]).toMatchObject({ from: "proton", memory: [saved] });
        expect(chatOf(stored()).turns[0]).toMatchObject({ from: "proton", memory: [] });
    });

    it("shows which questions of a saved chat were said rather than typed", () => {
        const question = { role: "user" as const, refs: [], sources: [], cards: [], blocks: [], createdAt: "2026-12-26T09:00:00Z" };
        const stored = {
            id: "c1", title: "This year", createdAt: "2026-12-26T09:00:00Z", updatedAt: "2026-12-26T09:00:00Z", canContinue: true, hidden: null,
            messages: [{ ...question, seq: 1, origin: "spoken", text: "How did we do?" }, { ...question, seq: 2, origin: "typed", text: "And last year?" }],
        } as unknown as ProtonSavedChat;

        expect(chatOf(stored).turns).toEqual([{ from: "you", text: "How did we do?", said: true }, { from: "you", text: "And last year?", said: false }]);
    });

    it("keeps a decided card as it was", () => {
        saveChat(2, { ...chat, actions: { a1: { kind: "done", message: "Alpha is on hold." } } });
        expect(loadChat(2).actions).toEqual({ a1: { kind: "done", message: "Alpha is on hold." } });
    });

    it("is dropped when the session resets, and an empty chat isn't kept", () => {
        saveChat(2, chat);
        resetSessionState();
        expect(loadChat(2)).toEqual(emptyChat);

        saveChat(2, chat);
        saveChat(2, emptyChat);
        expect(sessionStorage.getItem("proton:chat:2")).toBeNull();
        clearChats();
    });

    it("ignores what it can't read", () => {
        sessionStorage.setItem("proton:chat:2", "{not json");
        expect(loadChat(2)).toEqual(emptyChat);
        sessionStorage.setItem("proton:chat:2", JSON.stringify({ ...chat, userId: 9 }));
        expect(loadChat(2)).toEqual(emptyChat);
    });
});
