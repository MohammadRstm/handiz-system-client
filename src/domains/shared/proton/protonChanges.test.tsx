import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { personas } from "@/test/personas";
import { renderApp } from "@/test/renderApp";
import { resetProton } from "./protonStore";

const usage = { month: "2026-12-01", available: true, questionsAllowed: 300, questionsUsed: 3, questionsRemaining: 297, usedPct: 1, companyLimitReached: false, voiceAvailable: false, voiceMaxMinutes: 0 };

const change = (id: string, title: string, extra: Record<string, unknown> = {}) => ({
    id, tool: "propose_change_project_status", title, changes: [{ label: "Status", before: "Active", after: "On hold" }], area: "design",
    status: "succeeded", at: "2026-12-14T09:00:00Z", resultType: "project", resultId: 31, who: null, canUndo: true, ...extra,
});

const reverse = {
    id: "u1", tool: "propose_change_project_status", risk: "medium", expiresAt: "2099-01-01T00:00:00Z", target: null,
    preview: { title: "Resume Villa Mounir", changes: [{ label: "Status", before: "On hold", after: "Active" }], note: null, opensAfter: null, confirm: "standard", phrase: null, area: "design", irreversible: false, reach: null, runAt: null },
};

/** Proton's endpoints, with two changes made through it, recording what the page sends. */
function handlers() {
    const sent = { undone: [] as string[], confirmed: [] as unknown[] };
    return {
        sent,
        handlers: [
            http.get("/api/proton/usage", () => HttpResponse.json(usage)),
            http.get("/api/proton/briefing", () => HttpResponse.json({ items: [], more: 0 })),
            http.get("/api/proton/actions", () => HttpResponse.json([])),
            http.get("/api/proton/conversations", () => HttpResponse.json({ items: [], page: 1, pageSize: 50, totalCount: 0 })),
            http.get("/api/proton/changes", () => HttpResponse.json({
                days: 30,
                items: [
                    change("a1", "Put Villa Mounir on hold"),
                    change("a2", "Add a requirement to Clinic Badaro", { tool: "propose_add_requirement", changes: [{ label: "Requirement", before: null, after: "Lighting plan" }], canUndo: false }),
                ],
            })),
            http.post("/api/proton/changes/:id/undo", ({ params }) => {
                sent.undone.push(String(params.id));
                return HttpResponse.json({ conversationId: "c7", card: reverse });
            }),
            http.post("/api/proton/actions/:id/confirm", async ({ request, params }) => {
                sent.confirmed.push({ id: params.id, ...(await request.json() as object) });
                return HttpResponse.json({ actionId: params.id, status: "succeeded", message: "Villa Mounir is now active.", refs: [], uiCommands: [] });
            }),
        ],
    };
}

afterEach(() => {
    resetProton();
    sessionStorage.clear();
    localStorage.clear();
});

describe("What Proton changed", () => {
    it("lists the changes as their cards showed them, with Undo only where a card puts one back", async () => {
        const { handlers: h } = handlers();
        renderApp("/design/assistant?view=changes", personas.designAdmin, ...h);

        expect(await screen.findByText("Put Villa Mounir on hold")).toBeInTheDocument();
        expect(screen.getByText("Lighting plan", { exact: false })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: 'Undo "Put Villa Mounir on hold"' })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: 'Undo "Add a requirement to Clinic Badaro"' })).not.toBeInTheDocument();
    });

    it("shows the reverse card on Undo and changes nothing until it is confirmed, in the change's conversation", async () => {
        const { handlers: h, sent } = handlers();
        renderApp("/design/assistant?view=changes", personas.designAdmin, ...h);
        const user = userEvent.setup();

        await user.click(await screen.findByRole("button", { name: 'Undo "Put Villa Mounir on hold"' }));
        const card = await screen.findByRole("group", { name: "Resume Villa Mounir" });
        expect(sent.undone).toEqual(["a1"]);
        expect(sent.confirmed).toEqual([]);

        await user.click(within(card).getByRole("button", { name: "Confirm" }));
        expect(await within(card).findByText("Villa Mounir is now active.")).toBeInTheDocument();
        expect(sent.confirmed).toEqual([{ id: "u1", conversationId: "c7" }]);
    });

    it("is reached from the chat list", async () => {
        const { handlers: h } = handlers();
        renderApp("/design/assistant", personas.designAdmin, ...h);
        const user = userEvent.setup();

        const list = await screen.findByRole("complementary", { name: "Your chats with Proton" });
        await user.click(within(list).getByRole("button", { name: "What I changed" }));
        expect(await screen.findByText("Put Villa Mounir on hold")).toBeInTheDocument();
        expect(window.location.search).toBe("?view=changes");
    });
});
