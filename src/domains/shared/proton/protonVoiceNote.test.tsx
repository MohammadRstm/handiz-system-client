import { act, renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeProton, currentChat, recordingNote, resetProton } from "./protonStore";
import { sseError, sseReply } from "./protonTesting";
import { useHeyProton } from "./wake/useHeyProton";
import { startWakeListener } from "./wake/wakeListener";
import { personas } from "@/test/personas";
import { renderApp } from "@/test/renderApp";
import { stubVoice } from "@/test/voice";

vi.mock("./wake/wakeListener", () => ({ startWakeListener: vi.fn() }));

const usage = {
    month: "2026-10-01", available: true, questionsAllowed: 300, questionsUsed: 3, questionsRemaining: 297, usedPct: 1, companyLimitReached: false,
    voiceAvailable: true, voiceMaxMinutes: 10,
};

const answer = (reply: string) => ({
    conversationId: "c1", reply, refs: [], limited: false, usage, sources: [], uiCommands: [], choices: [], quickReplies: [], suggestions: [],
    pendingActions: [], pendingAction: null, decided: [], memory: [], rolledOver: false,
});

const ended = { type: "not_found", code: "proton_conversation_ended", message: "I no longer have our earlier chat, so we're starting fresh." };
const busy = { type: "service_unavailable", code: "proton_voice_unavailable", message: "I couldn't write out that voice note just now.", errors: null, traceId: "t" };

/** Proton with voice on. `writtenOut` answers each recording sent, `answers` each question. */
function protonWith(writtenOut: (() => Response)[], answers: (() => Response)[] = [], available: Partial<typeof usage> = {}) {
    const sent = { recordings: [] as (string | null)[], questions: [] as Record<string, unknown>[] };
    return {
        sent,
        handlers: [
            http.get("/api/proton/usage", () => HttpResponse.json({ ...usage, ...available })),
            http.get("/api/proton/briefing", () => HttpResponse.json({ items: [], more: 0 })),
            http.get("/api/proton/actions", () => HttpResponse.json([])),
            http.post("/api/proton/voice-notes", ({ request }) => {
                sent.recordings.push(request.headers.get("content-type"));
                return writtenOut.shift()!();
            }),
            http.post("/api/proton/messages/stream", async ({ request }) => {
                sent.questions.push(await request.json() as Record<string, unknown>);
                return answers.shift()!();
            }),
        ],
    };
}

const words = (text: string) => () => HttpResponse.json({ text });

async function openPanel() {
    // the Help page focuses its own search box once it has loaded; wait for it, or it takes the keyboard mid-question
    await screen.findByRole("textbox", { name: "Search Help" });
    await userEvent.click(await screen.findByRole("button", { name: /^Proton, / }));
    return within(await screen.findByRole("dialog", { name: "Proton" }));
}

let voice: ReturnType<typeof stubVoice>;

beforeEach(() => { voice = stubVoice(); });
afterEach(() => {
    voice.restore();
    resetProton();
    sessionStorage.clear();
    localStorage.clear();
});

describe("Voice notes to Proton", () => {
    it("are written out, asked in the chat and answered there", async () => {
        const { handlers, sent } = protonWith([words("How is Villa Mounir doing?")], [() => sseReply(answer("It is on track."))]);
        renderApp("/design/help", personas.designAdmin, ...handlers);
        const panel = await openPanel();

        await userEvent.click(await panel.findByRole("button", { name: "Send a voice note" }));
        const bar = within(await panel.findByRole("group", { name: "Voice note" }));
        // the recorder takes the place of the text box until it is sent or discarded
        expect(panel.queryByRole("textbox", { name: "Ask Proton" })).not.toBeInTheDocument();
        await userEvent.click(bar.getByRole("button", { name: "Send" }));

        expect(await panel.findByText("It is on track.")).toBeInTheDocument();
        expect(panel.getByText("How is Villa Mounir doing?")).toBeInTheDocument();
        expect(panel.getByTitle("Said, not typed")).toBeInTheDocument();
        expect(sent.recordings).toEqual([expect.stringContaining("multipart/form-data")]);
        expect(sent.questions).toEqual([expect.objectContaining({ conversationId: null, text: "How is Villa Mounir doing?", voiceNote: true })]);
        // the microphone is let go, and the text box is back
        expect(voice.stopTrack).toHaveBeenCalled();
        expect(panel.getByRole("textbox", { name: "Ask Proton" })).toBeInTheDocument();
    });

    it("keep the recording when it couldn't be written out, to send again", async () => {
        const { handlers, sent } = protonWith([() => HttpResponse.json(busy, { status: 503 }), words("How are we doing?")], [() => sseReply(answer("Well."))]);
        renderApp("/design/help", personas.designAdmin, ...handlers);
        const panel = await openPanel();

        await userEvent.click(await panel.findByRole("button", { name: "Send a voice note" }));
        await userEvent.click(await panel.findByRole("button", { name: "Send" }));
        expect(await panel.findByRole("alert")).toHaveTextContent(busy.message);
        expect(sent.questions).toEqual([]);

        await userEvent.click(panel.getByRole("button", { name: "Send" }));
        expect(await panel.findByText("Well.")).toBeInTheDocument();
        expect(panel.queryByRole("alert")).not.toBeInTheDocument();
        // recorded once, sent twice
        expect(voice.recorders).toHaveLength(1);
        expect(sent.recordings).toHaveLength(2);
    });

    it("say in the chat why nothing was asked when the panel was closed meanwhile", async () => {
        let fail = () => {};
        const failing = new Promise<void>((resolve) => { fail = resolve; });
        const { handlers } = protonWith([]);
        renderApp("/design/help", personas.designAdmin,
            http.post("/api/proton/voice-notes", async () => { await failing; return HttpResponse.json(busy, { status: 503 }); }), ...handlers);
        const panel = await openPanel();

        await userEvent.click(await panel.findByRole("button", { name: "Send a voice note" }));
        await userEvent.click(await panel.findByRole("button", { name: "Send" }));
        expect(await panel.findByText("Writing out your voice note…")).toBeInTheDocument();
        act(closeProton);
        fail();
        await waitFor(() => expect(currentChat().turns).toEqual([{ from: "error", text: busy.message }]));
    });

    it("stay voice notes when the chat had ended and they are asked again in a new one", async () => {
        const { handlers, sent } = protonWith([words("How are we doing?"), words("And next month?")],
            [() => sseReply(answer("Well.")), () => sseError(ended), () => sseReply(answer("Well too."))]);
        renderApp("/design/help", personas.designAdmin, ...handlers);
        const panel = await openPanel();
        const sendNote = async () => {
            await userEvent.click(await panel.findByRole("button", { name: "Send a voice note" }));
            await userEvent.click(await panel.findByRole("button", { name: "Send" }));
        };

        await sendNote();
        await panel.findByText("Well.");
        await sendNote();
        await panel.findByText("Well too.");

        expect(sent.questions.map(({ conversationId, text, voiceNote }) => ({ conversationId, text, voiceNote }))).toEqual([
            { conversationId: null, text: "How are we doing?", voiceNote: true },
            { conversationId: "c1", text: "And next month?", voiceNote: true },
            { conversationId: null, text: "And next month?", voiceNote: true },
        ]);
    });

    it("can be discarded, and give way to what is being typed", async () => {
        const { handlers, sent } = protonWith([]);
        renderApp("/design/help", personas.designAdmin, ...handlers);
        const panel = await openPanel();

        await userEvent.click(await panel.findByRole("button", { name: "Send a voice note" }));
        await userEvent.click(await panel.findByRole("button", { name: "Discard" }));
        expect(voice.stopTrack).toHaveBeenCalled();
        expect(sent.recordings).toEqual([]);

        await userEvent.type(panel.getByRole("textbox", { name: "Ask Proton" }), "How");
        expect(panel.queryByRole("button", { name: "Send a voice note" })).not.toBeInTheDocument();
        expect(panel.getByRole("button", { name: "Talk to Proton" })).toBeInTheDocument();
    });

    it("aren't offered while voice is off", async () => {
        const { handlers } = protonWith([], [], { voiceAvailable: false });
        renderApp("/design/help", personas.designAdmin, ...handlers);
        const panel = await openPanel();

        await panel.findByText("297 of 300 questions left this month");
        expect(panel.queryByRole("button", { name: "Send a voice note" })).not.toBeInTheDocument();
    });

    it("are never listened to for \"Hey Proton\"", async () => {
        localStorage.setItem("hourline-hey-proton", "on");
        const stop = vi.fn();
        vi.mocked(startWakeListener).mockResolvedValue({ stop, resume: () => Promise.resolve(), waitingForClick: false });
        const { result } = renderHook(() => useHeyProton(() => {}, "Hello"));
        await waitFor(() => expect(result.current.status).toBe("listening"));

        act(() => recordingNote(true));
        expect(result.current.status).toBe("paused");
        expect(stop).toHaveBeenCalledOnce();

        act(() => recordingNote(false));
        await waitFor(() => expect(result.current.status).toBe("listening"));
    });
});
