import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { P } from "@/app/permissions/codes";
import { personas, withPermissions } from "@/test/personas";
import { renderApp } from "@/test/renderApp";

const budget = {
    month: "2026-12-01",
    available: true,
    capUsd: 50,
    configuredCapUsd: 50,
    cap: null,
    spentUsd: 4.2,
    makingUsd: 0.56,
    usedUsd: 4.76,
    remainingUsd: 45.24,
    usedPct: 9,
    jobs: 7,
    unsuccessful: 1,
    making: [{
        id: 31, kind: "animate", status: "running", preset: "push_in", durationSeconds: 5,
        source: { id: 4, name: "Villa front" }, requestedBy: { id: 2, name: "Maya Khoury" }, by: "plan_run", planRunId: 9,
        createdAt: "2026-12-15T09:00:00Z", estimateUsd: 0.56,
    }],
    months: [
        { month: "2026-12-01", capUsd: 50, usedUsd: 4.76, jobs: 7 },
        { month: "2026-11-01", capUsd: 50, usedUsd: 0, jobs: 0 },
    ],
    byKind: [{ kind: "animate", jobs: 4, usedUsd: 3.36 }, { kind: "relight", jobs: 3, usedUsd: 1.4 }],
    byPerson: [{ userId: 2, name: "Maya Khoury", jobs: 7, byProton: 5, usedUsd: 4.76 }],
    bySource: [
        { by: "by_hand", jobs: 2, usedUsd: 1.4 },
        { by: "proton", jobs: 1, usedUsd: 0.84 },
        { by: "plan_run", jobs: 4, usedUsd: 2.52 },
    ],
    planRuns: [{
        runId: 9, startedBy: { id: 2, name: "Maya Khoury" }, status: "running", from: "2026-12-16", to: "2026-12-31",
        createdAt: "2026-12-15T08:00:00Z", limitUsd: 5, usedUsd: 2.52, jobs: 4,
    }],
    caps: [],
};

describe("Higgsfield's spending", () => {
    it("shows super admins the month against its cap and where it went, and sets the cap", async () => {
        const caps: unknown[] = [];
        renderApp("/company/higgsfield", personas.superAdmin,
            http.get("/api/social/generations/budget", () => HttpResponse.json(budget)),
            http.post("/api/social/generations/budget/caps", async ({ request }) => {
                caps.push(await request.json());
                const cap = { id: 1, month: "2026-12-01", amountUsd: 3, note: "Quiet month", setBy: "Rana Haddad", setAt: "2026-12-15T10:00:00Z" };
                return HttpResponse.json({ ...budget, capUsd: 3, cap, caps: [cap], remainingUsd: 0, usedPct: 100 });
            }));

        expect(await screen.findByRole("heading", { name: "Higgsfield" })).toBeInTheDocument();
        expect(await screen.findByText("the server's own cap")).toBeInTheDocument();
        const making = await screen.findByRole("table", { name: "Being made" });
        expect(within(making).getByText("A short video of Villa front")).toBeInTheDocument();
        expect(within(making).getByText("Plan with Proton")).toBeInTheDocument();
        expect(within(making).getByText("$0.56")).toBeInTheDocument();
        const sources = screen.getByRole("table", { name: "By hand or by Proton" });
        expect(within(sources).getByText("Proton, in a chat").closest("tr")).toHaveTextContent("$0.84");
        expect(within(screen.getByRole("table", { name: "By kind" })).getByText("Another light").closest("tr")).toHaveTextContent("$1.40");
        expect(within(screen.getByRole("table", { name: "By person" })).getByText("Maya Khoury").closest("tr")).toHaveTextContent("5");
        expect(within(screen.getByRole("table", { name: "Plan with Proton runs" })).getByText("Planning")).toBeInTheDocument();
        expect(screen.getByText("None yet: the server's own cap of $50.00 applies.")).toBeInTheDocument();

        const user = userEvent.setup();
        // at most $10,000, said next to the amount as it is typed
        await user.type(screen.getByLabelText("Cap (USD)"), "15000");
        expect(screen.getByText("Up to $10,000 a month.")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Set the cap" })).toBeDisabled();
        await user.clear(screen.getByLabelText("Cap (USD)"));
        // below what the month already used: every new job is held, and the page says so first
        await user.type(screen.getByLabelText("Cap (USD)"), "3");
        expect(screen.getByText(/Below what this month already used/)).toBeInTheDocument();
        await user.type(screen.getByLabelText("Note (optional)"), "Quiet month");
        await user.click(screen.getByRole("button", { name: "Set the cap" }));
        expect(await screen.findByText("The cap is now $3.00")).toBeInTheDocument();
        expect(caps).toEqual([{ amountUsd: 3, note: "Quiet month" }]);
        expect(within(await screen.findByRole("table", { name: "Caps set" })).getByText("Quiet month")).toBeInTheDocument();
        expect(screen.getByText("The cap is used up: nothing more can be made this month unless it is raised.")).toBeInTheDocument();
    });

    it("isn't a page for the social media area's own admins, who make the media", async () => {
        renderApp("/company/higgsfield", personas.socialAdmin);
        expect(await screen.findByRole("button", { name: "Help" })).toBeInTheDocument();
        expect(screen.queryByRole("heading", { name: "Higgsfield" })).not.toBeInTheDocument();
    });

    it("isn't a page for a super admin the permission was taken from", async () => {
        renderApp("/company/higgsfield", withPermissions(personas.superAdmin, { revoke: [P.HIGGSFIELD_BUDGET_MANAGE] }));
        expect(await screen.findByRole("button", { name: "Help" })).toBeInTheDocument();
        expect(screen.queryByRole("heading", { name: "Higgsfield" })).not.toBeInTheDocument();
    });

    it("says when Higgsfield isn't set up on the server", async () => {
        renderApp("/company/higgsfield", personas.superAdmin,
            http.get("/api/social/generations/budget", () => HttpResponse.json({ ...budget, available: false, making: [] })));
        expect(await screen.findByText(/Higgsfield isn't set up on this server/)).toBeInTheDocument();
        expect(screen.getByText("Nothing is being made right now.")).toBeInTheDocument();
    });
});
