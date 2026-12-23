import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Schemas } from "@/api/types";
import { companyHandlers } from "@/test/fixtures/company";
import { settings } from "@/test/fixtures/settings";
import { personas } from "@/test/personas";
import { renderApp } from "@/test/renderApp";

const rana = personas.superAdmin;
type Row = Schemas["EmployeeSummaryResponse"];

// Wednesday 30 September 2026, noon in Beirut
beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-30T09:00:00Z"));
});
afterEach(() => vi.useRealTimers());

const [karim] = settings.admins;
const yasmine: Row = {
    ...karim, id: 50, email: "support-staff-1@support-staff.invalid", firstName: "Yasmine", lastName: "Nasser", role: "staff", domain: null,
    team: null, position: "Cleaner", status: "active", online: false, lastSeenAt: null, sessionsRevokedAt: null, isJoker: false,
};

function api() {
    const calls: { call: string; body?: unknown }[] = [];
    const handlers = [
        http.get("/api/employees", () => HttpResponse.json({ items: [yasmine], page: 1, pageSize: 25, totalCount: 1 })),
        http.post("/api/employees/support-staff", async ({ request }) => {
            calls.push({ call: "POST staff", body: await request.json() });
            return HttpResponse.json({ ...yasmine, id: 51 }, { status: 201 });
        }),
        http.post("/api/time-off/support-staff", async ({ request }) => {
            const body = (await request.json()) as { userId: number; firstDay: string; lastDay: string; isPaid: boolean };
            calls.push({ call: "POST time off", body });
            return HttpResponse.json({ id: 9, person: null, ...body, reason: "", status: "approved", workingDays: 1, daysTaken: 0, requestedAt: "2026-09-30T09:00:00Z" }, { status: 201 });
        }),
        http.get("/api/teams", () => HttpResponse.json(settings.teams)),
        ...companyHandlers,
    ];
    return { calls, handlers };
}

describe("support staff on the company's people", () => {
    it("shows them with no account and no email", async () => {
        renderApp("/company/overview?tab=people", rana, ...api().handlers);
        const table = await screen.findByRole("table");
        const row = within(table).getByText("Yasmine Nasser").closest("tr") as HTMLElement;
        expect(within(row).getByText("Support staff")).toBeInTheDocument();
        expect(within(row).getByText("No account")).toBeInTheDocument();
        expect(within(row).queryByText(/support-staff\.invalid/)).not.toBeInTheDocument();
    });

    it("opens the add window and a support staff member's time off window from ?addStaff= and ?staffOff=", async () => {
        const { handlers } = api();
        renderApp("/company/overview?tab=people&addStaff=1", rana, ...handlers);
        expect(await screen.findByRole("dialog")).toHaveTextContent(/support staff/i);
        renderApp("/company/overview?tab=people&staffOff=50", rana, ...handlers);
        expect(await screen.findByRole("dialog", { name: /time off/i })).toBeInTheDocument();
    });

    it("adds one, saying what is missing before sending", async () => {
        const { calls, handlers } = api();
        renderApp("/company/overview?tab=people", rana, ...handlers);
        await userEvent.click(await screen.findByRole("button", { name: "Add support staff" }));
        const dialog = await screen.findByRole("dialog");
        await userEvent.click(within(dialog).getByRole("button", { name: "Add" }));
        expect(within(dialog).getByText("Enter their first name.")).toBeInTheDocument();
        expect(within(dialog).getByText("Enter their monthly salary.")).toBeInTheDocument();
        expect(calls).toEqual([]);

        await userEvent.type(within(dialog).getByLabelText("First name"), "Samir");
        await userEvent.type(within(dialog).getByLabelText("Last name"), "Aoun");
        await userEvent.type(within(dialog).getByLabelText("Job"), "Driver");
        await userEvent.type(within(dialog).getByLabelText("Monthly salary"), "450");
        await userEvent.click(within(dialog).getByRole("button", { name: "Add" }));
        await waitFor(() => expect(calls).toContainEqual({
            call: "POST staff",
            body: { firstName: "Samir", lastName: "Aoun", position: "Driver", startedOn: "2026-09-30", amount: 450, currency: "USD" },
        }));
    });

    it("records their time off, unpaid, and never offers a role, sign-in or business change", async () => {
        const { calls, handlers } = api();
        renderApp("/company/overview?tab=people", rana, ...handlers);
        const table = await screen.findByRole("table");
        const row = within(table).getByText("Yasmine Nasser").closest("tr") as HTMLElement;
        await userEvent.click(within(row).getByRole("button", { name: "More actions" }));
        expect(screen.queryByRole("button", { name: /Change role/ })).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /End all sessions/ })).not.toBeInTheDocument();
        await userEvent.click(screen.getByRole("button", { name: /Record time off/ }));

        const dialog = await screen.findByRole("dialog");
        await userEvent.click(within(dialog).getByRole("tab", { name: "Unpaid" }));
        await userEvent.click(within(dialog).getByRole("button", { name: "Record time off" }));
        await waitFor(() => expect(calls).toContainEqual({
            call: "POST time off",
            body: { userId: 50, firstDay: "2026-09-30", lastDay: "2026-09-30", isPaid: false },
        }));
    });
});
