import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resetSessionState } from "@/app/session/sessionReset";
import { currentChat, resetProton } from "./protonStore";
import { liveReply, sseError, sseReply } from "./protonTesting";
import { LOOK } from "./protonLost";
import { TYPING } from "./useTyping";
import { personas } from "@/test/personas";
import { renderApp } from "@/test/renderApp";

const usage = { month: "2026-10-01", available: true, questionsAllowed: 300, questionsUsed: 3, questionsRemaining: 297, usedPct: 1, companyLimitReached: false };

const action = {
    id: "a1",
    tool: "propose_change_project_status",
    risk: "medium",
    target: { type: "project", id: 42, name: "Villa Mounir", domain: "design" } as { type: string; id: number; name: string; domain: string | null } | null,
    preview: {
        title: "Put Villa Mounir on hold", changes: [{ label: "Status", before: "Active" as string | null, after: "On hold" }], note: "The project's domain is notified." as string | null,
        opensAfter: null as string | null, confirm: "standard", phrase: null as string | null, area: "design" as string | null, irreversible: false, reach: null as string | null,
    },
    expiresAt: "2099-01-01T00:00:00Z",
};

const reply = (text: string, cards: typeof action | (typeof action)[] | null = null) => ({
    conversationId: "c1",
    reply: text,
    refs: [{ type: "project", id: 42, name: "Villa Mounir", domain: "design" }],
    limited: false,
    usage: { ...usage, questionsUsed: 4, questionsRemaining: 296 },
    sources: [] as { label: string; period: string | null; comparedWith: string | null; partial: boolean; scope: string | null; omitted: string[] }[],
    uiCommands: [] as Record<string, unknown>[],
    choices: [] as { type: string; id: number; label: string; detail: string | null; domain: string | null }[],
    quickReplies: [] as { reply: string; label: string }[],
    suggestions: [] as string[],
    pendingActions: cards == null ? [] : Array.isArray(cards) ? cards : [cards],
    pendingAction: cards == null ? null : Array.isArray(cards) ? cards.at(-1) ?? null : cards,
    decided: [] as { action: typeof action; status: string; message: string; atOnce: boolean }[],
    memory: [] as { kind: string; noteId: string; text: string; replaced: string[] }[],
    rolledOver: false,
});

const noBriefing = { items: [] as unknown[], more: 0 };

// The page context the panel sends from the Help page.
const onHelp = { area: "design", page: "help", entityType: null, entityId: null, section: null, part: null, surface: null, tab: null, companyTab: null, from: null, to: null };

/** Proton's endpoints, recording what the panel sends. */
function protonHandlers(answers: ReturnType<typeof reply>[], confirmOpens: Record<string, unknown>[] = [], briefing = noBriefing, statuses: unknown[] = []) {
    const sent = { questions: [] as unknown[], decisions: [] as { path: string; body: unknown }[] };
    return {
        sent,
        handlers: [
            http.get("/api/proton/usage", () => HttpResponse.json(usage)),
            http.get("/api/proton/briefing", () => HttpResponse.json(briefing)),
            http.get("/api/proton/actions", () => HttpResponse.json(statuses)),
            http.post("/api/proton/messages/stream", async ({ request }) => {
                sent.questions.push(await request.json());
                return sseReply(answers.shift() ?? reply("Nothing more to say."));
            }),
            http.post("/api/proton/actions/:id/:decision", async ({ request, params }) => {
                sent.decisions.push({ path: `${params.id}/${params.decision}`, body: await request.json() });
                return params.decision === "confirm"
                    ? HttpResponse.json({ actionId: "a1", status: "succeeded", message: "Villa Mounir is now on hold.", refs: [], uiCommands: confirmOpens })
                    : HttpResponse.json({ actionId: "a1", status: "cancelled", message: "Cancelled. Nothing was changed.", refs: [], uiCommands: [] });
            }),
        ],
    };
}

async function openPanel() {
    const user = userEvent.setup();
    // the Help page focuses its own search box once it has loaded; wait for it, or it takes the keyboard mid-question
    await screen.findByRole("textbox", { name: "Search Help" });
    await user.click(await screen.findByRole("button", { name: /^Proton, / }));
    return { user, panel: await screen.findByRole("dialog", { name: "Proton" }) };
}

const ended = { type: "not_found", code: "proton_conversation_ended", message: "I no longer have our earlier chat, so we're starting fresh.", errors: null, traceId: "t" };

async function openAndAsk(question: string) {
    const { user, panel } = await openPanel();
    await user.type(within(panel).getByRole("textbox", { name: "Ask Proton" }), question);
    await user.click(within(panel).getByRole("button", { name: "Send" }));
    return { user, panel };
}

// Proton keeps its chat outside the page and in session storage, and the blob's place in local storage: each test
// starts in a fresh tab
afterEach(() => {
    resetProton();
    sessionStorage.clear();
    localStorage.clear();
});

describe("Proton", () => {
    it("answer a question with links to what it is about, and show the allowance, never money", async () => {
        const { handlers, sent } = protonHandlers([reply("Villa Mounir is active and 60% done.")]);
        renderApp("/design/help", personas.designAdmin, ...handlers);

        const { panel } = await openAndAsk("How is Villa Mounir doing?");

        expect(await within(panel).findByText("Villa Mounir is active and 60% done.")).toBeInTheDocument();
        expect(within(panel).getByRole("link", { name: "Villa Mounir" })).toHaveAttribute("href", "/design/projects/42");
        expect(within(panel).getByText("296 of 300 questions left this month")).toBeInTheDocument();
        expect(sent.questions).toEqual([{ conversationId: null, text: "How is Villa Mounir doing?", page: onHelp }]);
    });

    it("carry out a proposed change only on Confirm, sending nothing but its id and conversation", async () => {
        const { handlers, sent } = protonHandlers([reply("I can put it on hold. Please confirm.", action), reply("Okay.")]);
        renderApp("/design/help", personas.superAdmin, ...handlers);
        const { user, panel } = await openAndAsk("Put Villa Mounir on hold");

        const card = await within(panel).findByRole("group", { name: "Put Villa Mounir on hold" });
        expect(within(card).getByText("Medium risk")).toBeInTheDocument();
        expect(within(card).getByText("Active")).toBeInTheDocument();

        // "yes" goes to Proton as a question like any other: the app confirms nothing by itself, and the card stays
        // open unless the API's answer says the yes was taken
        await user.type(within(panel).getByRole("textbox", { name: "Ask Proton" }), "yes");
        await user.click(within(panel).getByRole("button", { name: "Send" }));
        await within(panel).findByText("Okay.");
        expect(sent.decisions).toEqual([]);
        expect(sent.questions[1]).toEqual({ conversationId: "c1", text: "yes", page: onHelp });
        expect(within(card).getByRole("button", { name: "Confirm" })).toBeEnabled();

        await user.click(within(card).getByRole("button", { name: "Confirm" }));
        expect(await within(card).findByText("Villa Mounir is now on hold.")).toBeInTheDocument();
        expect(sent.decisions).toEqual([{ path: "a1/confirm", body: { conversationId: "c1" } }]);
        expect(within(card).queryByRole("button", { name: "Confirm" })).not.toBeInTheDocument();
    });

    it("cancel a proposal, and show the API's reason when a confirmation is refused", async () => {
        const { handlers, sent } = protonHandlers([reply("Ready when you are.", action)]);
        renderApp("/design/help", personas.superAdmin, ...handlers);
        const { user, panel } = await openAndAsk("Put Villa Mounir on hold");
        const card = await within(panel).findByRole("group", { name: "Put Villa Mounir on hold" });

        await user.click(within(card).getByRole("button", { name: "Cancel" }));
        expect(await within(card).findByText("Cancelled. Nothing was changed.")).toBeInTheDocument();
        expect(sent.decisions.map((d) => d.path)).toEqual(["a1/cancel"]);
    });

    it("say why a confirmed change didn't happen", async () => {
        const { handlers } = protonHandlers([reply("Ready when you are.", action)]);
        // listed first, so it answers before the default confirmation
        renderApp("/design/help", personas.superAdmin,
            http.post("/api/proton/actions/:id/confirm", () => HttpResponse.json(
                { type: "business_rule", code: "status_unchanged", message: "The project is already on hold.", errors: null, traceId: "t" }, { status: 422 })),
            ...handlers);
        const { user, panel } = await openAndAsk("Put Villa Mounir on hold");
        const card = await within(panel).findByRole("group", { name: "Put Villa Mounir on hold" });

        await user.click(within(card).getByRole("button", { name: "Confirm" }));
        expect(await within(card).findByText("The project is already on hold.")).toBeInTheDocument();
    });

    /** The API's record of the card: what the app reads when the answer about it was lost. */
    const recordOf = (status: string, outcome: string, errorMessage: string | null = null, decidedAt: string | null = null) => ({
        id: "a1", tool: action.tool, title: action.preview.title, status, outcome, createdAt: "2026-10-08T09:00:00Z", decidedAt, resultType: null, resultId: null, errorMessage, who: null,
    });

    it("read what became of a change whose Confirm got no answer, instead of saying it wasn't made", async () => {
        const { handlers } = protonHandlers([reply("Ready when you are.", action)]);
        const records = [recordOf("executing", "running"), recordOf("succeeded", "done")];
        renderApp("/design/help", personas.superAdmin,
            http.post("/api/proton/actions/:id/confirm", () => HttpResponse.error()),
            http.get("/api/proton/actions", () => HttpResponse.json([records.length > 1 ? records.shift() : records[0]])),
            ...handlers);
        const { user, panel } = await openAndAsk("Put Villa Mounir on hold");
        const card = await within(panel).findByRole("group", { name: "Put Villa Mounir on hold" });

        await user.click(within(card).getByRole("button", { name: "Confirm" }));
        expect(await within(card).findByText(/Still being carried out/)).toBeInTheDocument();
        expect(within(card).queryByRole("button", { name: "Confirm" })).not.toBeInTheDocument();
        // it ends while the card waits, and the card says so by itself
        expect(await within(card).findByText("Done.", {}, { timeout: 5_000 })).toBeInTheDocument();
        expect(within(card).getByText(/Change made/)).toBeInTheDocument();
    });

    it("leave the card open when its Confirm never reached the API, and say when it can't tell", async () => {
        const { handlers } = protonHandlers([reply("Ready when you are.", action)]);
        let listed = true;
        renderApp("/design/help", personas.superAdmin,
            http.post("/api/proton/actions/:id/confirm", () => HttpResponse.error()),
            http.get("/api/proton/actions", () => (listed ? HttpResponse.json([recordOf("pending", "waiting")]) : HttpResponse.error())),
            ...handlers);
        const { user, panel } = await openAndAsk("Put Villa Mounir on hold");
        const card = await within(panel).findByRole("group", { name: "Put Villa Mounir on hold" });

        await user.click(within(card).getByRole("button", { name: "Confirm" }));
        expect(await within(card).findByText(/didn't get through, so nothing was changed/)).toBeInTheDocument();
        expect(within(card).getByRole("button", { name: "Confirm" })).toBeEnabled();

        listed = false;
        await user.click(within(card).getByRole("button", { name: "Confirm" }));
        expect(await within(card).findByText(/may or may not have gone through/)).toBeInTheDocument();
        expect(within(card).queryByRole("button", { name: "Confirm" })).not.toBeInTheDocument();
    });

    it("keep several cards open, and close only the one a newer proposal for the same change replaced", async () => {
        const second = { ...action, id: "a2", tool: "propose_add_requirement", preview: { ...action.preview, title: "Add a requirement to Villa Mounir" } };
        const revised = { ...action, id: "a3", preview: { ...action.preview, title: "Put Villa Mounir on hold until May" } };
        const { handlers } = protonHandlers([reply("Two changes to confirm.", [action, second]), reply("Changed it.", revised)]);
        renderApp("/design/help", personas.superAdmin, ...handlers);
        const { user, panel } = await openAndAsk("Put it on hold and add a requirement");

        const hold = await within(panel).findByRole("group", { name: "Put Villa Mounir on hold" });
        const requirement = within(panel).getByRole("group", { name: "Add a requirement to Villa Mounir" });
        expect(within(hold).getByRole("button", { name: "Confirm" })).toBeEnabled();
        expect(within(requirement).getByRole("button", { name: "Confirm" })).toBeEnabled();

        await user.type(within(panel).getByRole("textbox", { name: "Ask Proton" }), "Make the hold until May");
        await user.click(within(panel).getByRole("button", { name: "Send" }));
        await within(panel).findByRole("group", { name: "Put Villa Mounir on hold until May" });
        expect(within(hold).getByText("Replaced by a newer proposal.")).toBeInTheDocument();
        expect(within(requirement).getByRole("button", { name: "Confirm" })).toBeEnabled();
    });

    it("close a card the person answered in words, with what the API says became of it", async () => {
        const second = { ...action, id: "a2", tool: "propose_add_requirement", preview: { ...action.preview, title: "Add a requirement to Villa Mounir" } };
        const { handlers, sent } = protonHandlers([
            reply("Two changes for you.", [action, second]),
            { ...reply("Done: Villa Mounir is on hold."), decided: [{ action, status: "succeeded", message: "Villa Mounir is now on hold.", atOnce: false }] },
            { ...reply("Left as it was."), decided: [{ action: second, status: "cancelled", message: "Cancelled. Nothing was changed.", atOnce: false }] },
        ]);
        renderApp("/design/help", personas.superAdmin, ...handlers);
        const { user, panel } = await openAndAsk("Put it on hold and add a requirement");
        const hold = await within(panel).findByRole("group", { name: "Put Villa Mounir on hold" });
        const requirement = within(panel).getByRole("group", { name: "Add a requirement to Villa Mounir" });
        expect(within(hold).getByText("Or just tell me yes or no.")).toBeInTheDocument();

        await user.type(within(panel).getByRole("textbox", { name: "Ask Proton" }), "yes, put it on hold");
        await user.click(within(panel).getByRole("button", { name: "Send" }));
        expect(await within(hold).findByText("Villa Mounir is now on hold.")).toBeInTheDocument();
        expect(within(hold).queryByRole("button", { name: "Confirm" })).not.toBeInTheDocument();
        expect(within(hold).getByText("Change made · Design")).toBeInTheDocument();
        // the other card is still the person's to answer
        expect(within(requirement).getByRole("button", { name: "Confirm" })).toBeEnabled();

        await user.type(within(panel).getByRole("textbox", { name: "Ask Proton" }), "no, leave the requirement");
        await user.click(within(panel).getByRole("button", { name: "Send" }));
        expect(await within(requirement).findByText("Cancelled. Nothing was changed.")).toBeInTheDocument();
        // the yes and the no went to Proton as words: the app pressed nothing
        expect(sent.decisions).toEqual([]);
        expect(currentChat().actions).toEqual({ a1: { kind: "done", message: "Villa Mounir is now on hold." }, a2: { kind: "cancelled" } });
    });

    it("show a small change Proton made at once as a finished card, with nothing to confirm", async () => {
        const added = { ...action, id: "a2", tool: "propose_add_requirement", risk: "low", preview: { ...action.preview, title: "Add a requirement to Villa Mounir" } };
        const { handlers, sent } = protonHandlers([
            { ...reply("Added it."), decided: [{ action: added, status: "succeeded", message: "Added \"Call the client\" to Villa Mounir.", atOnce: true }] },
        ]);
        renderApp("/design/help", personas.superAdmin, ...handlers);
        const { panel } = await openAndAsk("Add a requirement to Villa Mounir: call the client");

        const card = await within(panel).findByRole("group", { name: "Add a requirement to Villa Mounir" });
        expect(within(card).getByText("Change made · Design")).toBeInTheDocument();
        expect(within(card).getByText('Added "Call the client" to Villa Mounir.')).toBeInTheDocument();
        expect(within(card).queryByRole("button", { name: "Confirm" })).not.toBeInTheDocument();
        expect(within(card).queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
        expect(sent.decisions).toEqual([]);
    });

    it("ask for a review first on a strong change, and name what to check where the card says so", async () => {
        const strong = { ...action, preview: { ...action.preview, confirm: "two_step", irreversible: true } };
        const typed = { ...action, id: "a2", tool: "propose_archive_project", preview: { ...action.preview, title: "Archive Villa Mounir", confirm: "typed", phrase: "Villa Mounir" } };
        const { handlers, sent } = protonHandlers([reply("Two changes to confirm.", [strong, typed])]);
        renderApp("/design/help", personas.superAdmin, ...handlers);
        const { user, panel } = await openAndAsk("Put it on hold and archive it");

        const hold = await within(panel).findByRole("group", { name: "Put Villa Mounir on hold" });
        expect(within(hold).getByText("Check carefully")).toBeInTheDocument();
        expect(within(hold).getByText("This can't be undone.")).toBeInTheDocument();
        expect(within(hold).queryByRole("button", { name: "Confirm" })).not.toBeInTheDocument();
        await user.click(within(hold).getByRole("button", { name: "Review" }));
        // armed a moment later, so a double click can't pass both steps
        expect(within(hold).getByRole("button", { name: "Confirm" })).toBeDisabled();
        await waitFor(() => expect(within(hold).getByRole("button", { name: "Confirm" })).toBeEnabled());

        // the strongest card names what it acts on, to check: nothing is typed into it
        const archive = within(panel).getByRole("group", { name: "Archive Villa Mounir" });
        expect(within(archive).getByText(/Check this is right before you confirm/)).toHaveTextContent("Villa Mounir");
        expect(within(archive).queryByRole("textbox")).not.toBeInTheDocument();
        expect(within(archive).queryByRole("button", { name: "Confirm" })).not.toBeInTheDocument();
        await user.click(within(archive).getByRole("button", { name: "Review" }));
        await waitFor(() => expect(within(archive).getByRole("button", { name: "Confirm" })).toBeEnabled());
        await user.click(within(archive).getByRole("button", { name: "Confirm" }));
        await within(archive).findByText("Villa Mounir is now on hold.");
        expect(sent.decisions).toEqual([{ path: "a2/confirm", body: { conversationId: "c1" } }]);
    });

    it("bring back a card that is still waiting after a reload, and say what became of one that isn't", async () => {
        const second = { ...action, id: "a2", tool: "propose_add_requirement", preview: { ...action.preview, title: "Add a requirement to Villa Mounir" } };
        const statuses = [
            { id: "a1", tool: action.tool, title: "Put Villa Mounir on hold", status: "pending", createdAt: "2026-10-08T09:00:00Z", decidedAt: null, resultType: null, resultId: null, errorMessage: null, who: null },
            { id: "a2", tool: second.tool, title: "Add a requirement to Villa Mounir", status: "succeeded", createdAt: "2026-10-08T09:00:00Z", decidedAt: "2026-10-08T09:01:00Z", resultType: "requirement", resultId: 5, errorMessage: null, who: null },
        ];
        const { handlers } = protonHandlers([reply("Two changes to confirm.", [action, second])], [], noBriefing, statuses);
        const first = renderApp("/design/help", personas.superAdmin, ...handlers);
        const { panel } = await openAndAsk("Put it on hold and add a requirement");
        await within(panel).findByRole("group", { name: "Put Villa Mounir on hold" });
        first.unmount();
        resetProton();

        renderApp("/design/help", personas.superAdmin, ...handlers);
        const { panel: again } = await openPanel();
        const hold = within(again).getByRole("group", { name: "Put Villa Mounir on hold" });
        expect(await within(hold).findByRole("button", { name: "Confirm" })).toBeEnabled();
        expect(within(within(again).getByRole("group", { name: "Add a requirement to Villa Mounir" })).getByText("Done.")).toBeInTheDocument();
    });

    it("show what an analytical answer is based on, and what it left out", async () => {
        const analysed = {
            ...reply("Hours rose 34%."),
            sources: [{
                label: "Hours compared", period: "1–7 Oct 2026", comparedWith: "1–7 Sep 2026", partial: true,
                scope: "all Design work", omitted: ["money: needs the financial:view permission"],
            }],
        };
        const { handlers } = protonHandlers([analysed]);
        renderApp("/design/help", personas.designAdmin, ...handlers);

        const { user, panel } = await openAndAsk("How did hours change?");

        const summary = await within(panel).findByText("Based on: Hours compared · 1–7 Oct 2026 (so far) vs 1–7 Sep 2026");
        await user.click(summary);
        expect(within(panel).getByText("Not included: money: needs the financial:view permission")).toBeInTheDocument();
    });

    it("open what Proton asks for beside the chat, and say so", async () => {
        const opening = {
            ...reply("Opening Villa Mounir's requirements."),
            uiCommands: [{ type: "open_project", label: "Villa Mounir", id: 42, domain: "design", section: "requirements", page: null, clientId: null, tab: null }],
        };
        const { handlers } = protonHandlers([opening]);
        renderApp("/design/help", personas.designAdmin, ...handlers);

        const { panel } = await openAndAsk("Take me to Villa Mounir's requirements");

        await waitFor(() => expect(`${window.location.pathname}${window.location.search}`).toBe("/design/projects/42?tab=requirements"));
        expect(await within(panel).findByText("Opened Villa Mounir.")).toBeInTheDocument();
        // no backdrop: the page stays in view and the chat stays open
        expect(document.querySelector(".drawer-scrim")).toBeNull();
        expect(screen.getByRole("dialog", { name: "Proton" })).toBeInTheDocument();
    });

    it("run every command of a reply: a place, a fill and both display choices", async () => {
        const opening = {
            ...reply("Opening the meetings, in the dark, quietly."),
            uiCommands: [
                { type: "open_page", label: "Meetings", page: "meetings", domain: "design" },
                { type: "refresh", label: "Refresh" },
                { type: "set_preference", label: "Theme", theme: "dark" },
                { type: "set_preference", label: "Sounds", sounds: false },
            ],
        };
        const { handlers } = protonHandlers([opening]);
        renderApp("/design/help", personas.designAdmin, ...handlers);

        const { panel } = await openAndAsk("Meetings, dark mode, and no sounds please");

        // the fourth one used to be dropped
        expect(await within(panel).findByText(/Message sounds are off\./)).toBeInTheDocument();
    });

    it("scroll to the part it names on this page, and say so in the chat when the page doesn't show it", async () => {
        const showing = {
            ...reply("The list of clients is on the Clients page."),
            uiCommands: [{ type: "show_spot", label: "the list of clients", spot: "clients_list" }],
        };
        const { handlers } = protonHandlers([showing]);
        // time runs as usual, and jumps ahead below while Proton looks for the part
        vi.useFakeTimers({ shouldAdvanceTime: true });
        try {
            renderApp("/design/help", personas.designAdmin, ...handlers);

            const { panel } = await openAndAsk("Show me the clients list");
            await within(panel).findByText("The list of clients is on the Clients page.");
            // nothing moves: the person stays on Help
            expect(window.location.pathname).toBe("/design/help");

            // Help has no list of clients: once Proton has looked for it long enough, the chat says so
            await act(async () => { await vi.advanceTimersByTimeAsync(9_000); });
            expect(await within(panel).findByText("I couldn't find the list of clients on this page.")).toBeInTheDocument();
        } finally {
            vi.useRealTimers();
        }
    });

    it("refuse commands it doesn't know or the person may not follow", async () => {
        const bad = {
            ...reply("Opening it."),
            uiCommands: [
                { type: "navigate_to_url", label: "x", id: null, domain: null, section: null, page: null, clientId: null, tab: null, url: "javascript:alert(1)" },
                { type: "open_project", label: "Site", id: 7, domain: "execution", section: null, page: null, clientId: null, tab: null },
            ],
        };
        const { handlers } = protonHandlers([bad]);
        renderApp("/design/help", personas.designAdmin, ...handlers);

        const { panel } = await openAndAsk("Open the site");

        expect(await within(panel).findByText("That couldn't be opened here.")).toBeInTheDocument();
        expect(window.location.pathname).toBe("/design/help");
    });

    it("offer matches as buttons, and send only the pick", async () => {
        const which = {
            ...reply("I found two. Which one do you mean?"),
            refs: [],
            choices: [
                { type: "project", id: 42, label: "Alpha House", detail: "Project · Design", domain: "design" },
                { type: "project", id: 43, label: "Alpha Tower", detail: "Project · Design", domain: "design" },
            ],
        };
        const { handlers, sent } = protonHandlers([which, reply("Opening Alpha Tower.")]);
        renderApp("/design/help", personas.designAdmin, ...handlers);

        const { user, panel } = await openAndAsk("Open Alpha");
        const options = await within(panel).findByRole("group", { name: "Options" });
        await user.click(within(options).getByRole("button", { name: /Alpha Tower/ }));

        expect(await within(panel).findByText("Opening Alpha Tower.")).toBeInTheDocument();
        expect(sent.questions[1]).toEqual({ conversationId: "c1", choice: { type: "project", id: 43 }, page: onHelp });
        // the options of an older reply can't be picked again
        expect(within(options).getByRole("button", { name: /Alpha House/ })).toBeDisabled();
    });

    it("open where a confirmed change's result shows, and again from the finished card", async () => {
        const created = {
            ...action,
            tool: "propose_create_project",
            target: null,
            preview: { ...action.preview, title: "Create a Design project", changes: [{ label: "Title", before: null, after: "Website Redesign" }], note: null, opensAfter: "the new project" },
        };
        const { handlers } = protonHandlers([reply("Shall I create it?", created)],
            [{ type: "open_project", label: "Website Redesign", id: 77, domain: "design", section: null, page: null, clientId: null, tab: null }]);
        renderApp("/design/help", personas.superAdmin, ...handlers);
        const { user, panel } = await openAndAsk("Create Website Redesign");

        const card = await within(panel).findByRole("group", { name: "Create a Design project" });
        expect(within(card).getByText("After you confirm, I'll open the new project.")).toBeInTheDocument();
        await user.click(within(card).getByRole("button", { name: "Confirm" }));

        await waitFor(() => expect(window.location.pathname).toBe("/design/projects/77"));
        expect(await within(card).findByText("Villa Mounir is now on hold. Opened Website Redesign.")).toBeInTheDocument();

        // the person moves on; the finished card still opens where the result shows
        act(() => {
            window.history.pushState(null, "", "/design/help");
            window.dispatchEvent(new PopStateEvent("popstate"));
        });
        await waitFor(() => expect(window.location.pathname).toBe("/design/help"));
        await user.click(within(card).getByRole("button", { name: "Open" }));
        await waitFor(() => expect(window.location.pathname).toBe("/design/projects/77"));
    });

    it("open nothing after a confirmed change the API sends no place for", async () => {
        const { handlers } = protonHandlers([reply("Shall I put it on hold?", action)], []);
        renderApp("/design/help", personas.superAdmin, ...handlers);
        const { user, panel } = await openAndAsk("Put Villa Mounir on hold, but keep me here");

        const card = await within(panel).findByRole("group", { name: action.preview.title });
        await user.click(within(card).getByRole("button", { name: "Confirm" }));

        expect(await within(card).findByText("Villa Mounir is now on hold.")).toBeInTheDocument();
        expect(window.location.pathname).toBe("/design/help");
        expect(within(card).queryByRole("button", { name: "Open" })).not.toBeInTheDocument();
    });

    it("greet the person by name, brief them without asking the model, and offer ways to start", async () => {
        const briefing = {
            items: [{
                project: { type: "project", id: 42, name: "Villa Mounir", domain: "design" }, domain: "design",
                facts: ["target date passed 6 days ago (2 Oct 2026)", "2 open requirements are overdue"],
            }],
            more: 2,
        };
        const { handlers, sent } = protonHandlers([reply("Here's what needs attention.")], [], briefing);
        renderApp("/design/help", personas.designAdmin, ...handlers);

        const { user, panel } = await openPanel();

        expect(await within(panel).findByText(/^Good (morning|afternoon|evening), Nadia\. A few things you may want to look at:$/)).toBeInTheDocument();
        expect(within(panel).getByRole("link", { name: "Villa Mounir" })).toHaveAttribute("href", "/design/projects/42");
        expect(within(panel).getByText(/target date passed 6 days ago/)).toBeInTheDocument();
        expect(within(panel).getByText("There are 2 more. Ask me what needs your attention.")).toBeInTheDocument();
        expect(sent.questions).toEqual([]);

        const starts = within(panel).getByRole("group", { name: "Ways to start" });
        await user.click(within(starts).getByRole("button", { name: "What needs my attention?" }));
        expect(await within(panel).findByText("Here's what needs attention.")).toBeInTheDocument();
        expect(sent.questions).toEqual([{ conversationId: null, text: "What needs my attention?", page: onHelp }]);
    });

    it("answer with a quick reply or a suggestion, sending only what the button is", async () => {
        const asking = { ...reply("Which period?"), refs: [], quickReplies: [{ reply: "this_month", label: "This month" }, { reply: "last_month", label: "Last month" }] };
        const suggesting = { ...reply("Last month had 120.0 h."), refs: [], suggestions: ["Compare with the month before", "Open the reports"] };
        const { handlers, sent } = protonHandlers([asking, suggesting, { ...reply("The month before had 98.0 h."), refs: [] }]);
        renderApp("/design/help", personas.designAdmin, ...handlers);

        const { user, panel } = await openAndAsk("How many hours?");
        const options = await within(panel).findByRole("group", { name: "Options" });
        await user.click(within(options).getByRole("button", { name: "Last month" }));
        const suggested = await within(panel).findByRole("group", { name: "Suggested replies" });
        await user.click(within(suggested).getByRole("button", { name: "Compare with the month before" }));

        expect(await within(panel).findByText("The month before had 98.0 h.")).toBeInTheDocument();
        expect(sent.questions.slice(1)).toEqual([
            { conversationId: "c1", reply: "last_month", page: onHelp },
            { conversationId: "c1", suggestion: 0, page: onHelp },
        ]);
        // what was tapped shows as the person's own message, and only the newest reply offers suggestions
        expect(within(panel).getByText("Compare with the month before", { selector: ".msg-text" })).toBeInTheDocument();
        expect(within(panel).queryByRole("group", { name: "Suggested replies" })).not.toBeInTheDocument();
    });

    it("carry on in a new conversation when the server no longer has the old one, and say so", async () => {
        const bodies: unknown[] = [];
        const answers = [reply("Hello!"), null, { ...reply("Villa Mounir is active."), conversationId: "c2" }];
        const { handlers } = protonHandlers([]);
        renderApp("/design/help", personas.designAdmin,
            http.post("/api/proton/messages/stream", async ({ request }) => {
                bodies.push(await request.json());
                const next = answers.shift();
                return next ? sseReply(next) : HttpResponse.json(ended, { status: 404 });
            }),
            ...handlers);

        const { user, panel } = await openAndAsk("Hi");
        await within(panel).findByText("Hello!");
        await user.type(within(panel).getByRole("textbox", { name: "Ask Proton" }), "How is Villa Mounir?");
        await user.click(within(panel).getByRole("button", { name: "Send" }));

        expect(await within(panel).findByText("Villa Mounir is active.")).toBeInTheDocument();
        expect(within(panel).getByText("I no longer have our earlier chat, so we're starting fresh.")).toBeInTheDocument();
        expect(within(panel).getAllByText("How is Villa Mounir?")).toHaveLength(1);
        expect(bodies).toEqual([
            { conversationId: null, text: "Hi", page: onHelp },
            { conversationId: "c1", text: "How is Villa Mounir?", page: onHelp },
            { conversationId: null, text: "How is Villa Mounir?", page: onHelp },
        ]);
    });

    it("say when a long chat carried on from a summary", async () => {
        const { handlers } = protonHandlers([{ ...reply("Still with you."), rolledOver: true }]);
        renderApp("/design/help", personas.designAdmin, ...handlers);

        const { panel } = await openAndAsk("And the month before?");

        expect(await within(panel).findByText("Our chat was getting long, so I kept a short summary of it and carried on.")).toBeInTheDocument();
    });

    it("keep the chat through a reload with open cards closed, and forget it on sign-out", async () => {
        const { handlers } = protonHandlers([reply("I can put it on hold. Please confirm.", action)]);
        const first = renderApp("/design/help", personas.superAdmin, ...handlers);
        const { panel } = await openAndAsk("Put Villa Mounir on hold");
        await within(panel).findByRole("group", { name: "Put Villa Mounir on hold" });
        first.unmount();
        // a reload: nothing is left in memory, only what the tab stored
        resetProton();

        renderApp("/design/help", personas.superAdmin, ...handlers);
        const { panel: again } = await openPanel();

        expect(within(again).getByText("Put Villa Mounir on hold", { selector: ".msg-text" })).toBeInTheDocument();
        const card = within(again).getByRole("group", { name: "Put Villa Mounir on hold" });
        expect(within(card).queryByRole("button", { name: "Confirm" })).not.toBeInTheDocument();
        expect(within(card).getByText("This card closed when the page reloaded. Ask me again if you still want it.")).toBeInTheDocument();

        resetSessionState();
        expect(Object.keys(sessionStorage).filter((key) => key.startsWith("proton:"))).toEqual([]);
    });

    it("write the answer as it arrives, say what it is doing, and replace what an earlier step wrote", async () => {
        const live = liveReply();
        const { handlers } = protonHandlers([]);
        renderApp("/design/help", personas.designAdmin, http.post("/api/proton/messages/stream", () => live.response()), ...handlers);

        const { panel } = await openAndAsk("How did hours change?");
        live.send("status", { text: "Comparing the hours…" });
        expect(await within(panel).findByText("Comparing the hours…")).toBeInTheDocument();

        live.send("delta", { trip: 1, text: "Let me check." });
        expect(await within(panel).findByText("Let me check.")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /^Proton, / })).toHaveAccessibleName("Proton, answering");

        // the next step's text replaces the first's
        live.send("delta", { trip: 2, text: "Hours rose " });
        live.send("delta", { trip: 2, text: "34%." });
        expect(await within(panel).findByText("Hours rose 34%.")).toBeInTheDocument();
        expect(within(panel).queryByText("Let me check.")).not.toBeInTheDocument();

        live.finish({ ...reply("Hours rose 34% on last week."), refs: [] });
        expect(await within(panel).findByText("Hours rose 34% on last week.")).toBeInTheDocument();
        expect(within(panel).queryByText("Hours rose 34%.")).not.toBeInTheDocument();
        expect(within(panel).queryByText("Comparing the hours…")).not.toBeInTheDocument();
    });

    it("name the tools it uses while it works, and under the answer once it is in", async () => {
        const live = liveReply();
        const { handlers } = protonHandlers([]);
        renderApp("/design/help", personas.designAdmin, http.post("/api/proton/messages/stream", () => live.response()), ...handlers);

        const { panel } = await openAndAsk("Is cement getting dearer for our projects?");
        live.send("status", { text: "Going through the projects…", tool: "Projects" });
        live.send("status", { text: "Searching the web…", tool: "Web search" });
        const using = await within(panel).findByRole("list", { name: "What Proton is using" });
        await waitFor(() => expect(within(using).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Projects", "Web search"]));

        live.finish({ ...reply("It went up a little."), refs: [] });
        expect(await within(panel).findByText("Used: Projects · Web search")).toBeInTheDocument();
        expect(within(panel).queryByRole("list", { name: "What Proton is using" })).not.toBeInTheDocument();
    });

    it("type an answer out word by word, and keep it in place when it is finished", async () => {
        TYPING.on = true;
        try {
            const live = liveReply();
            const { handlers } = protonHandlers([]);
            renderApp("/design/help", personas.designAdmin, http.post("/api/proton/messages/stream", () => live.response()), ...handlers);

            const { panel } = await openAndAsk("What is late?");
            live.send("delta", { trip: 1, text: "Library fit-out is **12 days** late " });
            const first = await within(panel).findByText("Library");
            expect(first).toHaveClass("proton-word");

            live.finish({ ...reply("Library fit-out is **12 days** late and nobody is on it."), refs: [] });
            await waitFor(() => expect(panel.querySelector(".proton-turn.proton .proton-md")).toHaveTextContent("Library fit-out is 12 days late and nobody is on it."), { timeout: 5_000 });
            // the same word on screen, not a new copy that would fade in again
            expect(within(panel).getByText("Library")).toBe(first);
        } finally {
            TYPING.on = false;
        }
    });

    it("stop an answer half-way, keeping nothing of it", async () => {
        const live = liveReply();
        const { handlers } = protonHandlers([]);
        renderApp("/design/help", personas.designAdmin, http.post("/api/proton/messages/stream", () => live.response()), ...handlers);

        const { user, panel } = await openAndAsk("Summarise the month");
        live.send("delta", { trip: 1, text: "This month, " });
        await within(panel).findByText("This month,");
        await user.click(within(panel).getByRole("button", { name: "Stop" }));

        expect(await within(panel).findByText("Stopped. That answer wasn't kept.")).toBeInTheDocument();
        expect(within(panel).queryByText("This month,")).not.toBeInTheDocument();
        expect(within(panel).getByRole("button", { name: "Send" })).toBeInTheDocument();
        expect(panel.querySelector(".proton-turn.error")).toBeNull();
    });

    it("say what a stopped question had already changed, and nothing of what was changed before it", async () => {
        LOOK.firstMs = 10;
        const live = liveReply();
        const { handlers } = protonHandlers([]);
        const before = { ...recordOf("succeeded", "done", null, new Date(Date.now() - 60_000).toISOString()), id: "a0", title: "Rename Villa Mounir" };
        renderApp("/design/help", personas.superAdmin,
            http.post("/api/proton/messages/stream", () => live.response()),
            http.get("/api/proton/actions", () => HttpResponse.json([recordOf("succeeded", "done", null, new Date().toISOString()), before])),
            ...handlers);

        const { user, panel } = await openAndAsk("Put Villa Mounir on hold");
        live.send("status", { text: "Making the change…" });
        await user.click(await within(panel).findByRole("button", { name: "Stop" }));

        expect(await within(panel).findByText("What became of the changes in that question. Done: Put Villa Mounir on hold.")).toBeInTheDocument();
        expect(within(panel).queryByText(/Rename Villa Mounir/)).not.toBeInTheDocument();
    });

    it("drop an answer still coming when the person signs out, so it never reaches whoever signs in next", async () => {
        const live = liveReply();
        const { handlers } = protonHandlers([]);
        renderApp("/design/help", personas.designAdmin, http.post("/api/proton/messages/stream", () => live.response()), ...handlers);

        const { panel } = await openAndAsk("Compare everyone's hours this month");
        live.send("delta", { trip: 1, text: "Comparing… " });
        await within(panel).findByText("Comparing…");

        // the person signs out (or another account signs in in another tab) while the answer is still coming
        resetSessionState();
        live.finish({ ...reply("Rana logged 162 hours, Karim 98."), uiCommands: [{ type: "open_page", label: "Reports", page: "reports" }] });

        // nothing of it lands in the next person's chat: not the answer, not even a note that it stopped
        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(currentChat().turns).toEqual([]);
        expect(JSON.stringify(sessionStorage)).not.toContain("162 hours");
        expect(screen.queryByText("Rana logged 162 hours, Karim 98.")).not.toBeInTheDocument();
    });

    it("say why an answer that had started couldn't finish", async () => {
        const { handlers } = protonHandlers([]);
        renderApp("/design/help", personas.designAdmin,
            http.post("/api/proton/messages/stream", () => sseError({ type: "unavailable", code: "proton_unavailable", message: "Sorry, I couldn't answer that just now. Please try again." })),
            ...handlers);

        const { panel } = await openAndAsk("Summarise the month");

        expect(await within(panel).findByText("Sorry, I couldn't answer that just now. Please try again.")).toBeInTheDocument();
        expect(await screen.findByRole("button", { name: "Proton, something went wrong" })).toBeInTheDocument();
    });

    it("remember what the person typed when they ask, and list and forget it", async () => {
        const { handlers } = protonHandlers([reply("D'accord.")]);
        const saved: unknown[] = [];
        let memories = [] as { id: number; text: string; createdAt: string }[];
        renderApp("/design/help", personas.designAdmin,
            http.post("/api/proton/memories", async ({ request }) => {
                const body = await request.json() as { text: string };
                saved.push(body);
                memories = [{ id: 7, text: body.text, createdAt: "2026-10-09T09:00:00Z" }];
                return HttpResponse.json(memories[0], { status: 201 });
            }),
            http.get("/api/proton/memories", () => HttpResponse.json(memories)),
            http.delete("/api/proton/memories/:id", () => { memories = []; return new HttpResponse(null, { status: 204 }); }),
            ...handlers);
        const { user, panel } = await openAndAsk("Answer in French from now on");
        await within(panel).findByText("D'accord.");

        await user.click(within(panel).getByRole("button", { name: "Remember this" }));
        expect(await within(panel).findByText("I'll remember that.")).toBeInTheDocument();
        expect(saved).toEqual([{ conversationId: "c1", text: "Answer in French from now on" }]);

        await user.click(within(panel).getByRole("button", { name: "Proton options" }));
        await user.click(await screen.findByRole("menuitem", { name: "What I remember" }));
        expect(await within(panel).findByText("Answer in French from now on")).toBeInTheDocument();
        await user.click(within(panel).getByRole("button", { name: 'Forget "Answer in French from now on"' }));
        expect(await within(panel).findByText(/Nothing yet/)).toBeInTheDocument();
        await user.click(within(panel).getByRole("button", { name: "Back to the chat" }));
        expect(within(panel).getByText("D'accord.")).toBeInTheDocument();
    });

    it("say under the answer what it saved to its memory of the person, where they can take it back", async () => {
        const saved = { kind: "saved", noteId: "k7x2", text: "Works from the site office on Tuesdays.", replaced: ["Works from the site office on Mondays."] };
        const { handlers } = protonHandlers([{ ...reply("Noted: Tuesdays at the site office."), memory: [saved] }]);
        const deleted: string[] = [];
        renderApp("/design/help", personas.superAdmin,
            http.delete("/api/proton/memory-file/notes/:noteId", ({ params }) => { deleted.push(String(params.noteId)); return new HttpResponse(null, { status: 200 }); }),
            ...handlers);
        const { user, panel } = await openAndAsk("From now on I'm at the site office on Tuesdays, not Mondays");

        const line = (await within(panel).findByText("Saved to memory")).closest(".proton-memory-line") as HTMLElement;
        expect(within(line).getByText("Works from the site office on Tuesdays.")).toBeInTheDocument();
        expect(line).toHaveTextContent("Instead of: Works from the site office on Mondays.");

        await user.click(within(line).getByRole("button", { name: 'Take back "Works from the site office on Tuesdays."' }));
        expect(await within(line).findByText("Taken back.")).toBeInTheDocument();
        expect(deleted).toEqual(["k7x2"]);
        expect(within(line).queryByRole("button")).not.toBeInTheDocument();
    });

    it("say what it removed from its memory, with nothing to take back", async () => {
        const { handlers } = protonHandlers([{ ...reply("Forgotten."), memory: [{ kind: "forgotten", noteId: "k7x2", text: "Works from the site office on Tuesdays.", replaced: [] }] }]);
        renderApp("/design/help", personas.superAdmin, ...handlers);
        const { panel } = await openAndAsk("Forget where I work on Tuesdays");

        const line = (await within(panel).findByText("Removed from memory")).closest(".proton-memory-line") as HTMLElement;
        expect(within(line).getByText("Works from the site office on Tuesdays.")).toBeInTheDocument();
        expect(within(line).queryByRole("button")).not.toBeInTheDocument();
    });

    it("list what it noted about someone it keeps a memory file for, to forget one note or all of them", async () => {
        const { handlers } = protonHandlers([]);
        let notes = [
            { id: "k7x2", text: "Works from the site office on Tuesdays.", savedAt: "2026-12-14T09:00:00Z" },
            { id: "m3pq", text: "Wants Execution margins above 15%.", savedAt: "2026-12-14T09:05:00Z" },
        ];
        const file = () => ({ notes, maxNotes: 40, maxChars: 6000, usedChars: notes.reduce((sum, n) => sum + n.text.length, 0), enabled: true });
        renderApp("/design/help", personas.superAdmin,
            http.get("/api/proton/memories", () => HttpResponse.json([])),
            http.get("/api/proton/memory-file", () => HttpResponse.json(file())),
            http.delete("/api/proton/memory-file/notes/:noteId", ({ params }) => { notes = notes.filter((n) => n.id !== params.noteId); return new HttpResponse(null, { status: 200 }); }),
            http.delete("/api/proton/memory-file", () => { notes = []; return new HttpResponse(null, { status: 200 }); }),
            ...handlers);
        const { user, panel } = await openPanel();
        await user.click(within(panel).getByRole("button", { name: "Proton options" }));
        await user.click(await screen.findByRole("menuitem", { name: "What I remember" }));

        const noted = await within(panel).findByRole("region", { name: "What I noted about you" });
        expect(await within(noted).findByText("Works from the site office on Tuesdays.")).toBeInTheDocument();
        expect(noted).toHaveTextContent("2 of 40 notes.");

        await user.click(within(noted).getByRole("button", { name: 'Forget the note "Works from the site office on Tuesdays."' }));
        await waitFor(() => expect(within(noted).queryByText("Works from the site office on Tuesdays.")).not.toBeInTheDocument());
        expect(within(noted).getByText("Wants Execution margins above 15%.")).toBeInTheDocument();

        await user.click(within(noted).getByRole("button", { name: "Forget all" }));
        expect(await within(noted).findByText("Nothing yet.")).toBeInTheDocument();
        expect(within(noted).queryByRole("button", { name: "Forget all" })).not.toBeInTheDocument();
    });

    it("show no memory file to someone Proton keeps none for, and never ask the API for one", async () => {
        const { handlers } = protonHandlers([]);
        let asked = false;
        renderApp("/design/help", personas.designAdmin,
            http.get("/api/proton/memories", () => HttpResponse.json([])),
            http.get("/api/proton/memory-file", () => { asked = true; return HttpResponse.json({ type: "forbidden", code: "forbidden", message: "Not allowed.", errors: null, traceId: "t" }, { status: 403 }); }),
            ...handlers);
        const { user, panel } = await openPanel();
        await user.click(within(panel).getByRole("button", { name: "Proton options" }));
        await user.click(await screen.findByRole("menuitem", { name: "What I remember" }));

        expect(await within(panel).findByText(/Nothing yet/)).toBeInTheDocument();
        expect(within(panel).queryByRole("region", { name: "What I noted about you" })).not.toBeInTheDocument();
        expect(asked).toBe(false);
    });

    it("opens in a browser whose scrollIntoView returns a Promise, as newer Chrome does", async () => {
        // regression: the thread's scroll effect returned that Promise, and React tried to call it as a cleanup
        const scroll = Element.prototype.scrollIntoView;
        Element.prototype.scrollIntoView = () => Promise.resolve() as unknown as void;
        try {
            const { handlers } = protonHandlers([reply("All quiet.")]);
            renderApp("/design/help", personas.designAdmin, ...handlers);
            const { panel } = await openAndAsk("Anything new?");
            expect(await within(panel).findByText("All quiet.")).toBeInTheDocument();
            expect(screen.queryByText("Something went wrong on this page")).not.toBeInTheDocument();
        } finally {
            Element.prototype.scrollIntoView = scroll;
        }
    });

    it("offers to talk only when voice is switched on, and typing still works", async () => {
        const { handlers } = protonHandlers([reply("Villa Mounir is active.")]);
        renderApp("/design/help", personas.designAdmin,
            http.get("/api/proton/usage", () => HttpResponse.json({ ...usage, voiceAvailable: true, voiceMaxMinutes: 10 })), ...handlers);

        const { panel } = await openPanel();
        expect(within(panel).getByRole("button", { name: "Talk to Proton" })).toBeInTheDocument();
        expect(within(panel).getByRole("textbox", { name: "Ask Proton" })).toBeInTheDocument();
    });

    it("doesn't offer to talk when voice is off", async () => {
        const { handlers } = protonHandlers([]);
        renderApp("/design/help", personas.designAdmin, ...handlers);

        const { panel } = await openPanel();
        expect(within(panel).queryByRole("button", { name: "Talk to Proton" })).not.toBeInTheDocument();
    });

    it("isn't offered to someone without proton:use", async () => {
        const noProton = { ...personas.designEmployee, permissions: personas.designEmployee.permissions.filter((p) => p !== "proton:use") };
        renderApp("/design/help", noProton);
        await screen.findByRole("button", { name: "Help" });
        await waitFor(() => expect(screen.queryByRole("button", { name: /^Proton, / })).not.toBeInTheDocument());
    });
});

describe("Proton asks before it speaks", () => {
    const offer = { id: 7, moment: "day_start", text: "3 things could use a look today. Want me to go through them?", ask: "What needs my attention today?" };

    /** The offer the API has for the person, recording what is asked of it and what the person answers. */
    function offerHandlers(waiting: typeof offer | null = offer) {
        const seen = { asked: [] as unknown[], answers: [] as { id: string; body: unknown }[] };
        return {
            seen,
            handlers: [
                http.post("/api/proton/offers/next", async ({ request }) => {
                    seen.asked.push(await request.json());
                    return HttpResponse.json({ offer: seen.answers.length > 0 ? null : waiting });
                }),
                http.post("/api/proton/offers/:id/answer", async ({ request, params }) => {
                    seen.answers.push({ id: String(params.id), body: await request.json() });
                    return new HttpResponse(null, { status: 204 });
                }),
            ],
        };
    }

    it("shows only a question beside the blob, and on a yes opens the chat and asks it for the person", async () => {
        const { handlers, sent } = protonHandlers([reply("Villa Mounir's invoice is 30 days overdue.")]);
        const offers = offerHandlers();
        renderApp("/design/help", personas.designAdmin, ...offers.handlers, ...handlers);
        await screen.findByRole("textbox", { name: "Search Help" });

        const note = await screen.findByRole("group", { name: "Proton asks" });
        expect(within(note).getByText(offer.text)).toBeInTheDocument();
        // nothing is open and nothing was asked of Proton yet
        expect(screen.queryByRole("dialog", { name: "Proton" })).not.toBeInTheDocument();
        expect(sent.questions).toEqual([]);
        expect(offers.seen.asked[0]).toEqual({ projectId: null });

        await userEvent.click(within(note).getByRole("button", { name: "Yes" }));

        const panel = await screen.findByRole("dialog", { name: "Proton" });
        expect(await within(panel).findByText("Villa Mounir's invoice is 30 days overdue.")).toBeInTheDocument();
        expect(within(panel).getByText(offer.ask)).toBeInTheDocument();
        expect(sent.questions).toEqual([{ conversationId: null, text: offer.ask, page: onHelp }]);
        expect(offers.seen.answers).toEqual([{ id: "7", body: { answer: "accepted" } }]);
        expect(screen.queryByRole("group", { name: "Proton asks" })).not.toBeInTheDocument();
    });

    it("takes not now for an answer: the note goes, the chat stays closed and nothing is asked", async () => {
        const { handlers, sent } = protonHandlers([]);
        const offers = offerHandlers();
        renderApp("/design/help", personas.designAdmin, ...offers.handlers, ...handlers);

        const note = await screen.findByRole("group", { name: "Proton asks" });
        await userEvent.click(within(note).getByRole("button", { name: "Not now" }));

        await waitFor(() => expect(screen.queryByRole("group", { name: "Proton asks" })).not.toBeInTheDocument());
        expect(offers.seen.answers).toEqual([{ id: "7", body: { answer: "declined" } }]);
        expect(screen.queryByRole("dialog", { name: "Proton" })).not.toBeInTheDocument();
        expect(sent.questions).toEqual([]);
    });

    it("steps aside while the chat is open, and comes back if it is still waiting", async () => {
        const { handlers } = protonHandlers([]);
        const offers = offerHandlers();
        renderApp("/design/help", personas.designAdmin, ...offers.handlers, ...handlers);
        await screen.findByRole("group", { name: "Proton asks" });

        const { user, panel } = await openPanel();
        expect(screen.queryByRole("group", { name: "Proton asks" })).not.toBeInTheDocument();
        // opening the chat themselves is not an answer
        expect(offers.seen.answers).toEqual([]);

        await user.click(within(panel).getByRole("button", { name: "Close" }));
        expect(await screen.findByRole("group", { name: "Proton asks" })).toBeInTheDocument();
    });

    it("asks nothing of someone who turned its offers off", async () => {
        const { handlers } = protonHandlers([]);
        const offers = offerHandlers();
        renderApp("/design/help", { ...personas.designAdmin, protonSpeaksFirst: false }, ...offers.handlers, ...handlers);

        await screen.findByRole("button", { name: /^Proton, / });
        expect(screen.queryByRole("group", { name: "Proton asks" })).not.toBeInTheDocument();
        expect(offers.seen.asked).toEqual([]);
    });
});

describe("Proton's follow-ups", () => {
    const kept = (text: string, extra: Record<string, unknown> = {}) => ({
        id: 7, kind: "reminder", text, dueAt: "2099-01-01T08:00:00Z", overdue: false, status: "open", createdAt: "2026-12-15T09:00:00Z",
        project: null, client: null, person: null, ...extra,
    });

    it("say under the answer what it started keeping track of, where it can be dropped at once", async () => {
        const { handlers } = protonHandlers([{ ...reply("I'll remind you."), commitments: [{ kind: "kept", commitment: kept("Call the bank") }] } as ReturnType<typeof reply>]);
        const closed: unknown[] = [];
        renderApp("/design/help", personas.designAdmin,
            http.post("/api/proton/commitments/:id/close", async ({ params, request }) => {
                closed.push({ id: params.id, body: await request.json() });
                return HttpResponse.json(kept("Call the bank", { status: "dropped" }));
            }),
            ...handlers);
        const { user, panel } = await openAndAsk("Remind me on Friday at 10 to call the bank");

        const line = (await within(panel).findByText("Keeping track")).closest(".proton-memory-line") as HTMLElement;
        expect(line).toHaveTextContent("Reminder: Call the bank");
        expect(line).toHaveTextContent("due ");
        await user.click(within(line).getByRole("button", { name: 'Stop keeping track of "Call the bank"' }));
        expect(await within(line).findByText("Dropped.")).toBeInTheDocument();
        expect(closed).toEqual([{ id: "7", body: { done: false } }]);
    });

    it("say when a card will run, schedule it on Confirm with nothing changed yet, and cancel it before its time", async () => {
        const later = { ...action, preview: { ...action.preview, runAt: "2099-01-01T07:00:00Z" } };
        const { handlers, sent } = protonHandlers([reply("I can do that on Monday. Please confirm.", later)]);
        const cancelled: string[] = [];
        renderApp("/design/help", personas.superAdmin,
            http.post("/api/proton/actions/:id/confirm", () => HttpResponse.json({
                actionId: "a1", status: "scheduled", message: "Scheduled for Thu 1 Jan 2099, 09:00. I'll do it then and tell you how it went.", refs: [], uiCommands: [],
            })),
            http.post("/api/proton/scheduled/:id/cancel", ({ params }) => {
                cancelled.push(String(params.id));
                return HttpResponse.json({ actionId: "a1", status: "cancelled", message: "Cancelled. Nothing will be changed.", refs: [], uiCommands: [] });
            }),
            ...handlers);
        const { user, panel } = await openAndAsk("Put Villa Mounir on hold on Monday at 9");

        const card = await within(panel).findByRole("group", { name: "Put Villa Mounir on hold" });
        expect(card).toHaveTextContent(/Runs .+, once you confirm\. Nothing changes before then\./);
        await user.click(within(card).getByRole("button", { name: "Confirm" }));

        expect(await within(card).findByText(/^Change scheduled/)).toBeInTheDocument();
        expect(card).toHaveTextContent("I'll do it then and tell you how it went.");
        expect(sent.decisions).toEqual([]);

        await user.click(within(card).getByRole("button", { name: "Cancel it" }));
        expect(await within(card).findByText("Cancelled. Nothing was changed.")).toBeInTheDocument();
        expect(cancelled).toEqual(["a1"]);
    });

    it("list what it keeps track of, late ones marked, to mark done or drop, and the changes it will make later, to cancel", async () => {
        const { handlers } = protonHandlers([]);
        let commitments = [
            kept("Send the revised drawings", { id: 1, kind: "promise", overdue: true, dueAt: "2026-12-10T07:00:00Z", project: { type: "project", id: 42, name: "Villa Mounir", domain: "design" } }),
            kept("The signed permit", { id: 2, kind: "waiting_on", dueAt: null }),
        ];
        let scheduled = [{ id: "a9", tool: "propose_change_project_status", title: "Put Alpha Tower on hold", changes: [], runAt: "2099-01-01T07:00:00Z", confirmedAt: "2026-12-15T09:00:00Z" }];
        const closed: unknown[] = [];
        renderApp("/design/help", personas.designAdmin,
            http.get("/api/proton/follow-ups", () => HttpResponse.json({ commitments, scheduled })),
            http.post("/api/proton/commitments/:id/close", async ({ params, request }) => {
                const body = await request.json() as { done: boolean };
                closed.push({ id: Number(params.id), done: body.done });
                commitments = commitments.filter((c) => c.id !== Number(params.id));
                return HttpResponse.json(kept("x"));
            }),
            http.post("/api/proton/scheduled/:id/cancel", () => {
                scheduled = [];
                return HttpResponse.json({ actionId: "a9", status: "cancelled", message: "Cancelled.", refs: [], uiCommands: [] });
            }),
            ...handlers);
        const { user, panel } = await openPanel();
        await user.click(within(panel).getByRole("button", { name: "Proton options" }));
        await user.click(await screen.findByRole("menuitem", { name: "What I'm keeping track of" }));

        const late = (await within(panel).findByText("Send the revised drawings")).closest("li") as HTMLElement;
        expect(late).toHaveClass("proton-follow-up-late");
        expect(late).toHaveTextContent("You said you would:");
        expect(late).toHaveTextContent(/was due .+ · Villa Mounir/);

        await user.click(within(panel).getByRole("button", { name: 'Mark "Send the revised drawings" done' }));
        await waitFor(() => expect(within(panel).queryByText("Send the revised drawings")).not.toBeInTheDocument());
        await user.click(within(panel).getByRole("button", { name: 'Drop "The signed permit"' }));
        expect(await within(panel).findByText(/Nothing yet/)).toBeInTheDocument();
        expect(closed).toEqual([{ id: 1, done: true }, { id: 2, done: false }]);

        const later = within(panel).getByRole("region", { name: "Changes I'll make later" });
        await user.click(within(later).getByRole("button", { name: 'Cancel "Put Alpha Tower on hold"' }));
        await waitFor(() => expect(within(panel).queryByRole("region", { name: "Changes I'll make later" })).not.toBeInTheDocument());
    });
});
