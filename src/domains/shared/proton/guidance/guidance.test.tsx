import { act, renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { personas } from "@/test/personas";
import { renderApp } from "@/test/renderApp";
import { asking, resetProton, stepAside, useProton } from "../protonStore";
import { liveReply } from "../protonTesting";
import { isOn, setOpensPages, type ProtonEvidence } from "./guidance";
import { clearOfPart } from "./stepAside";

const usage = { month: "2026-10-01", available: true, questionsAllowed: 300, questionsUsed: 3, questionsRemaining: 297, usedPct: 1, companyLimitReached: false };

const page = (name: string, label: string, fit = "exact", differs: string | null = null) =>
    ({ opens: { type: "open_page", page: name, domain: "design", label }, fit, differs }) as unknown as ProtonEvidence["links"][number];

const people = page("people", "Design's people");
const clients = page("clients", "Design's clients", "near", "it opens without this filter");
const projects = page("projects", "Design's projects", "sources", "the page has its own days");

const reply = (text: string, evidence: ProtonEvidence | null, uiCommands: unknown[] = []) => ({
    conversationId: "c1", reply: text, refs: [], limited: false, usage, sources: [], uiCommands, choices: [], quickReplies: [], suggestions: [],
    pendingActions: [], pendingAction: null, decided: [], memory: [], commitments: [], blocks: [], rolledOver: false, evidence,
});

/** The Help page with Proton's panel open, and an answer the test writes as it goes. */
async function ask(persona = personas.designAdmin) {
    const live = liveReply();
    renderApp("/design/help", persona,
        http.get("/api/proton/usage", () => HttpResponse.json(usage)),
        http.get("/api/proton/briefing", () => HttpResponse.json({ items: [], more: 0 })),
        http.get("/api/proton/actions", () => HttpResponse.json([])),
        http.post("/api/proton/messages/stream", () => live.response()));
    const user = userEvent.setup();
    const search = await screen.findByRole("textbox", { name: "Search Help" });
    await user.click(await screen.findByRole("button", { name: /^Proton, / }));
    const panel = await screen.findByRole("dialog", { name: "Proton" });
    const send = async () => {
        await user.type(within(panel).getByRole("textbox", { name: "Ask Proton" }), "Who is overloaded?");
        await user.click(within(panel).getByRole("button", { name: "Send" }));
    };
    return { live, user, panel, search, send };
}

/** The page shown behind the panel, by its link in the menu. */
const onHelp = () => screen.queryByRole("textbox", { name: "Search Help" }) !== null;
const offered = (panel: HTMLElement) => within(panel).findByRole("button", { name: "Show Design's people" });

afterEach(() => {
    setOpensPages(true);
    resetProton();
    sessionStorage.clear();
    localStorage.clear();
});

describe("An answer's evidence", () => {
    it("opens its main page while the answer is written, with the way back", async () => {
        const { live, user, panel, send } = await ask();
        await send();
        live.send("evidence", { main: people, links: [] });
        // the page is there before the answer's first word
        await waitFor(() => expect(onHelp()).toBe(false));

        live.send("delta", { trip: 2, text: "Two people are over their hours." });
        live.finish(reply("Two people are over their hours.", { main: people, links: [] }));
        expect(await within(panel).findByText("Opened Design's people to show it.")).toBeInTheDocument();

        await user.click(within(panel).getByRole("button", { name: "Go back" }));
        await waitFor(() => expect(onHelp()).toBe(true));
        // back where they were: the page is offered again, not opened again
        expect(await offered(panel)).toBeInTheDocument();
    });

    it("moves once an answer: the finished reply doesn't open its page a second time", async () => {
        const { live, user, panel, send } = await ask();
        await send();
        live.send("evidence", { main: people, links: [] });
        await waitFor(() => expect(onHelp()).toBe(false));
        // they go elsewhere themselves while it is still writing
        const menu = () => screen.getAllByRole("button", { name: /^Projects/ }).find((b) => b.classList.contains("nav-item"))!;
        await user.click(menu());
        await waitFor(() => expect(menu()).toHaveAttribute("aria-current", "page"));
        live.finish(reply("Two people are over their hours.", { main: people, links: [] }));
        await within(panel).findByText(/Two people are over their hours/);
        expect(menu()).toHaveAttribute("aria-current", "page");
        expect(within(panel).queryByRole("button", { name: "Go back" })).not.toBeInTheDocument();
    });

    it("is only offered when they used the page since they asked", async () => {
        const { live, user, panel, search, send } = await ask();
        await send();
        await user.click(search);
        live.finish(reply("Two people are over their hours.", { main: people, links: [] }));
        const show = await offered(panel);
        expect(onHelp()).toBe(true);

        // their own click opens it, whatever they were doing
        await user.click(show);
        await waitFor(() => expect(onHelp()).toBe(false));
        expect(await within(panel).findByText("Opened Design's people to show it.")).toBeInTheDocument();
    });

    it("is only offered while something they wrote waits on the page", async () => {
        const { live, user, panel, search, send } = await ask();
        await user.type(search, "overtime");
        await send();
        live.finish(reply("Two people are over their hours.", { main: people, links: [] }));
        await offered(panel);
        expect(onHelp()).toBe(true);
    });

    it("is only offered over an open window", async () => {
        const { live, panel, send } = await ask();
        const window = document.createElement("div");
        window.className = "scrim";
        document.body.append(window);
        try {
            await send();
            live.finish(reply("Two people are over their hours.", { main: people, links: [] }));
            await offered(panel);
            expect(onHelp()).toBe(true);
        } finally {
            window.remove();
        }
    });

    it("is only offered when they closed the panel meanwhile", async () => {
        const { live, user, panel, send } = await ask();
        await send();
        await user.click(within(panel).getByRole("button", { name: "Close" }));
        live.finish(reply("Two people are over their hours.", { main: people, links: [] }));
        await user.click(await screen.findByRole("button", { name: /^Proton, / }));
        await offered(await screen.findByRole("dialog", { name: "Proton" }));
        expect(onHelp()).toBe(true);
    });

    it("is only offered to someone who chose so, in Proton's options", async () => {
        const { live, user, panel, send } = await ask();
        await user.click(within(panel).getByRole("button", { name: "Proton options" }));
        await user.click(screen.getByRole("menuitemcheckbox", { name: "Only offer pages" }));
        await send();
        live.finish(reply("Two people are over their hours.", { main: people, links: [] }));
        await offered(panel);
        expect(onHelp()).toBe(true);
        // and it is remembered in this browser
        expect(localStorage.getItem("proton:opens-pages")).toBe("no");
    });

    it("is only offered on a phone, where the page would open behind the chat", async () => {
        const width = window.innerWidth;
        Object.assign(window, { innerWidth: 400 });
        try {
            const { live, panel, send } = await ask();
            await send();
            live.finish(reply("Two people are over their hours.", { main: people, links: [] }));
            await offered(panel);
            expect(onHelp()).toBe(true);
        } finally {
            Object.assign(window, { innerWidth: width });
        }
    });

    it("lists the pages behind it, says how they differ, and opens one only when pressed", async () => {
        const { live, user, panel, send } = await ask();
        await send();
        live.finish(reply("It comes from two lists.", { main: null, links: [projects] }));
        expect(await within(panel).findByText("Worked out from")).toBeInTheDocument();
        const link = within(panel).getByRole("button", { name: "Design's projects" });
        expect(link).toHaveAttribute("title", "The page has its own days.");
        expect(onHelp()).toBe(true);
        await user.click(link);
        await waitFor(() => expect(onHelp()).toBe(false));
    });

    it("says under the main page how it differs from the answer", async () => {
        const { live, panel, send } = await ask();
        await send();
        live.finish(reply("Three clients owe money.", { main: clients, links: [people] }));
        expect(await within(panel).findByText("It opens without this filter.")).toBeInTheDocument();
        expect(within(panel).getByText("See also")).toBeInTheDocument();
    });

    it("leaves out a page this person can't open here", async () => {
        const { live, panel, send } = await ask();
        await send();
        const salaries = { ...page("salaries", "Salaries"), opens: { type: "open_page", page: "salaries", label: "Salaries" } } as unknown as typeof people;
        live.finish(reply("Pay is up.", { main: salaries, links: [{ ...people, opens: { ...people.opens, domain: "execution" } }] }));
        await within(panel).findByText(/Pay is up/);
        expect(within(panel).queryByRole("button", { name: /Salaries|people/ })).not.toBeInTheDocument();
        expect(onHelp()).toBe(true);
    });

    it("leaves what they asked to open to open as ever", async () => {
        const { live, panel, send } = await ask();
        await send();
        live.finish(reply("Here are the clients.", { main: null, links: [people] }, [clients.opens]));
        expect(await within(panel).findByText("Opened Design's clients.")).toBeInTheDocument();
        expect(within(panel).getByRole("button", { name: "Design's people" })).toBeInTheDocument();
    });
});

describe("Being on a page already", () => {
    const at = { pathname: "/design/financials", search: "?tab=billing&from=2026-12-01&to=2026-12-26" };

    it("is the same page on the same tab, days and filters", () => {
        expect(isOn("/design/financials?from=2026-12-01&to=2026-12-26&tab=billing", at)).toBe(true);
        // the page would open on its own days, not the ones on screen
        expect(isOn("/design/financials?tab=billing", at)).toBe(false);
        expect(isOn("/design/financials", at)).toBe(false);
        expect(isOn("/design/financials", { pathname: "/design/financials", search: "" })).toBe(true);
        expect(isOn("/design/financials?tab=billing&from=2026-11-01&to=2026-11-30", at)).toBe(false);
        expect(isOn("/design/projects", at)).toBe(false);
    });
});

describe("The panel stepping aside", () => {
    const panel = { x: 860, y: 16, width: 400, height: 560 };
    const laptop = { width: 1280, height: 665 };

    it("goes to the other side when that leaves the part wholly in view", () => {
        expect(clearOfPart({ x: 900, y: 120, width: 200, height: 80 }, panel, laptop)).toEqual({ side: "left" });
        expect(clearOfPart({ x: 100, y: 120, width: 200, height: 80 }, { ...panel, x: 16 }, laptop)).toEqual({ side: "right" });
    });

    it("goes under a part as wide as the page", () => {
        expect(clearOfPart({ x: 240, y: 186, width: 1000, height: 98 }, panel, laptop)).toEqual({ top: 296 });
    });

    it("stays when it covers nothing, or has no room under a part it covers on either side", () => {
        expect(clearOfPart({ x: 300, y: 120, width: 200, height: 80 }, panel, laptop)).toBeNull();
        expect(clearOfPart({ x: 900, y: 600, width: 200, height: 60 }, panel, laptop)).toBeNull();
        expect(clearOfPart({ x: 240, y: 120, width: 1000, height: 300 }, panel, laptop)).toBeNull();
    });

    it("has its own height back for the next question, and stays on the side it went to", () => {
        const { result } = renderHook(() => useProton());
        const askAfter = (aside: Parameters<typeof stepAside>[0]) => act(() => { stepAside(aside); asking(); });
        askAfter({ top: 296 });
        expect(result.current.aside).toBeNull();
        askAfter({ side: "left" });
        expect(result.current.aside).toEqual({ side: "left" });
    });
});
