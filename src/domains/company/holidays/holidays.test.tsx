import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { P } from "@/app/permissions/codes";
import { fmtDayDateY } from "@/shared/format/time";
import { projectHandlers } from "@/test/fixtures";
import { companyHandlers } from "@/test/fixtures/company";
import { personas, withPermissions } from "@/test/personas";
import { renderApp } from "@/test/renderApp";
import type { Holiday } from "../../shared/holidays/holidaysApi";

const rana = personas.superAdmin;
const christmas: Holiday = { id: 4, name: "Christmas", days: ["2026-12-25"], starts: [] };
const listed = (...holidays: Holiday[]) => http.get("/api/holidays", () => HttpResponse.json(holidays));

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // Wednesday 2 December 2026, noon in Beirut
    vi.setSystemTime(new Date("2026-12-02T10:00:00Z"));
});
afterEach(() => vi.useRealTimers());

// the company calendar's month view, where super admins set holidays
const calendar = (path: string, ...handlers: Parameters<typeof renderApp>[2][]) => renderApp(path, rana,
    http.get("/api/company/calendar", ({ request }) => HttpResponse.json({ year: Number(new URL(request.url).searchParams.get("year")), days: [] })),
    ...handlers, ...companyHandlers);

describe("Company holidays on the company calendar", () => {
    it("shows the month's holidays and adds one on the days picked, saying whose hours become overtime", async () => {
        const sent: unknown[] = [];
        calendar("/company/calendar?month=2026-12", listed(christmas),
            http.get("/api/holidays/hours", () => HttpResponse.json({ people: 2 })),
            http.post("/api/holidays", async ({ request }) => {
                sent.push(await request.json());
                return HttpResponse.json({ id: 9, name: "Independence day", days: ["2026-12-07"] }, { status: 201 });
            }));
        expect(await screen.findByRole("button", { name: "Christmas" })).toBeInTheDocument();

        await userEvent.click(screen.getByRole("button", { name: "Add holiday" }));
        const dialog = await screen.findByRole("dialog", { name: "Add holiday" });
        await userEvent.type(within(dialog).getByLabelText("Name"), "Independence day");
        // a day another holiday covers can't be picked
        expect(within(dialog).getByRole("button", { name: `${fmtDayDateY("2026-12-25")}, Christmas` })).toBeDisabled();
        await userEvent.click(within(dialog).getByRole("button", { name: fmtDayDateY("2026-12-07") }));
        expect(await within(dialog).findByText(/2 people already logged hours on these days/)).toBeInTheDocument();

        await userEvent.click(within(dialog).getByRole("button", { name: "Add holiday" }));
        await waitFor(() => expect(sent).toEqual([{ name: "Independence day", days: ["2026-12-07"] }]));
    });

    it("adds one from the year: the month first, from a list, then its days", async () => {
        const sent: unknown[] = [];
        calendar("/company/calendar", listed(christmas),
            http.post("/api/holidays", async ({ request }) => {
                sent.push(await request.json());
                return HttpResponse.json({ id: 9, name: "Boxing day", days: ["2026-12-26"] }, { status: 201 });
            }));
        await userEvent.click(await screen.findByRole("button", { name: "Add holiday" }));
        const dialog = await screen.findByRole("dialog", { name: "Add holiday" });
        // no days to pick until a month is chosen; holidays start from November 2026
        expect(within(dialog).queryByRole("button", { name: fmtDayDateY("2026-12-26") })).toBeNull();
        await userEvent.type(within(dialog).getByLabelText("Name"), "Boxing day");
        await userEvent.click(within(dialog).getByRole("button", { name: "Month" }));
        expect(screen.queryByRole("option", { name: "October 2026" })).toBeNull();
        await userEvent.click(screen.getByRole("option", { name: "December 2026" }));
        await userEvent.click(within(dialog).getByRole("button", { name: fmtDayDateY("2026-12-26") }));
        await userEvent.click(within(dialog).getByRole("button", { name: "Add holiday" }));
        await waitFor(() => expect(sent).toEqual([{ name: "Boxing day", days: ["2026-12-26"] }]));
    });

    it("lets a day start at a time instead of the whole day, and shows it half red from then", async () => {
        const sent: unknown[] = [];
        calendar("/company/calendar?month=2026-12", listed({ id: 7, name: "Christmas Eve", days: ["2026-12-24"], starts: [{ day: "2026-12-24", minute: 780 }] }),
            http.post("/api/holidays", async ({ request }) => {
                sent.push(await request.json());
                return HttpResponse.json({ id: 9, name: "New Year's Eve", days: ["2026-12-31"], starts: [{ day: "2026-12-31", minute: 780 }] }, { status: 201 });
            }));
        expect(await screen.findByText(/^from 1(:00)? PM$/)).toBeInTheDocument();
        expect(document.querySelector(".cc-day.holiday.part")).not.toBeNull();

        await userEvent.click(screen.getByRole("button", { name: "Add holiday" }));
        const dialog = await screen.findByRole("dialog", { name: "Add holiday" });
        await userEvent.type(within(dialog).getByLabelText("Name"), "New Year's Eve");
        await userEvent.click(within(dialog).getByRole("button", { name: fmtDayDateY("2026-12-31") }));
        await userEvent.click(within(dialog).getByRole("button", { name: /^When .* starts$/ }));
        await userEvent.click(screen.getByRole("option", { name: /^From 1(:00)? PM$/ }));
        await userEvent.click(within(dialog).getByRole("button", { name: "Add holiday" }));
        await waitFor(() => expect(sent).toEqual([{ name: "New Year's Eve", days: ["2026-12-31"], starts: [{ day: "2026-12-31", minute: 780 }] }]));
    });

    it("opens the holiday form on the month shown, and asks for a name and a day before saving", async () => {
        const sent: unknown[] = [];
        calendar("/company/calendar?month=2027-03", listed(),
            http.post("/api/holidays", async ({ request }) => { sent.push(await request.json()); return HttpResponse.json(christmas, { status: 201 }); }));
        await userEvent.click(await screen.findByRole("button", { name: "Add holiday" }));
        const dialog = await screen.findByRole("dialog", { name: "Add holiday" });
        expect(within(dialog).getByText("March 2027")).toBeInTheDocument();
        await userEvent.click(within(dialog).getByRole("button", { name: "Add holiday" }));
        expect(within(dialog).getByText("Name the holiday.")).toBeInTheDocument();
        expect(within(dialog).getByText("Pick at least one day.")).toBeInTheDocument();
        expect(sent).toEqual([]);
    });

    it("opens a holiday to remove it", async () => {
        const removed: string[] = [];
        calendar("/company/calendar?month=2026-12", listed(christmas),
            http.delete("/api/holidays/:id", ({ params }) => { removed.push(String(params.id)); return new HttpResponse(null, { status: 204 }); }));
        await userEvent.click(await screen.findByRole("button", { name: "Christmas" }));
        const dialog = await screen.findByRole("dialog", { name: "Holiday" });
        expect(within(dialog).getByLabelText("Name")).toHaveValue("Christmas");
        await userEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
        await userEvent.click(within(dialog).getByRole("button", { name: "Remove Christmas" }));
        await waitFor(() => expect(removed).toEqual(["4"]));
    });

    it("opens on the month a holiday link names", async () => {
        calendar("/company/calendar?holidays=2027-05", listed({ id: 6, name: "Eid al-Adha", days: ["2027-05-16"], starts: [] }));
        expect(await screen.findByText("Eid al-Adha")).toBeInTheDocument();
        expect(screen.getByText("May 2027", { selector: ".cc-period" })).toBeInTheDocument();
    });

    it("lets only those who set the working time change holidays", async () => {
        renderApp("/company/calendar?month=2026-12", withPermissions(rana, { revoke: [P.WORKING_TIME_MANAGE] }), listed(christmas),
            http.get("/api/company/calendar", () => HttpResponse.json({ year: 2026, days: [] })), ...companyHandlers);
        expect(await screen.findByText("Christmas")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Add holiday" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Christmas" })).toBeNull();
    });
});

describe("Company holidays for the staff", () => {
    it("names the holiday on its day in the calendar", async () => {
        renderApp("/design/calendar", personas.designEmployee, listed(christmas), http.get("/api/meetings", () => HttpResponse.json([])), ...projectHandlers);
        expect(await screen.findByRole("group", { name: `${fmtDayDateY("2026-12-25")}, Christmas` })).toHaveTextContent("Christmas");
    });

    it("opens the calendar on the month a holiday notification names", async () => {
        renderApp("/design/calendar?month=2027-05", personas.designEmployee, listed({ id: 6, name: "Eid al-Adha", days: ["2027-05-16"], starts: [] }),
            http.get("/api/meetings", () => HttpResponse.json([])), ...projectHandlers);
        expect(await screen.findByRole("group", { name: `${fmtDayDateY("2027-05-16")}, Eid al-Adha` })).toHaveTextContent("Eid al-Adha");
    });
});
