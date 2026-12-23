import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { companyHandlers } from "@/test/fixtures/company";
import { personas } from "@/test/personas";
import { renderApp } from "@/test/renderApp";
import { fmtDayDateY } from "@/shared/format/time";
import { shadeOf, type CalendarDay } from "./companyCalendarApi";

const rana = personas.superAdmin;

const year = {
    year: 2026,
    days: [
        { day: "2026-11-30", minutes: 120, people: 1, off: 0 },
        { day: "2026-12-01", minutes: 960, people: 3, off: 1 },
        { day: "2026-12-03", minutes: 0, people: 0, off: 2 },
    ],
};

const tuesday: CalendarDay = {
    day: "2026-12-01",
    holiday: null,
    minutes: 960,
    departments: [
        { name: "Interior", minutes: 600, people: 2 },
        { name: null, minutes: 360, people: 1 },
    ],
    projects: [{
        id: 7, title: "Villa Kadmous", code: "ID26Q4001-VK", tint: null, minutes: 600,
        people: [{
            id: 12, name: "Maya Aoun", department: "Interior", minutes: 150,
            entries: [
                { id: 1, startedAt: "2026-12-01T07:00:00Z", endedAt: "2026-12-01T09:00:00Z", minutes: 120, description: "Kitchen plans" },
                { id: 2, startedAt: "2026-12-01T11:00:00Z", endedAt: "2026-12-01T11:30:00Z", minutes: 30, description: "" },
            ],
        }],
    }],
    timeOff: [{ id: 30, name: "Georges Rahme", department: "Structure", paid: true }],
};

const handlers = [
    http.get("/api/company/calendar", () => HttpResponse.json(year)),
    http.get("/api/holidays", () => HttpResponse.json([{ id: 4, name: "Christmas", days: ["2026-12-25"] }])),
    http.get("/api/company/calendar/days/:day", () => HttpResponse.json(tuesday)),
    ...companyHandlers,
];

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // Wednesday 2 December 2026, noon in Beirut
    vi.setSystemTime(new Date("2026-12-02T10:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("The company calendar", () => {
    it("shades each day by its hours against the busiest, the holidays in red and time off in yellow", async () => {
        renderApp("/company/calendar", rana, ...handlers);
        // hours and time off: half green, half yellow
        const busiest = await screen.findByRole("button", { name: `${fmtDayDateY("2026-12-01")}, 16h by 3 people, 1 on time off` });
        expect(busiest).toHaveClass("lv4", "off");
        expect(screen.getByRole("button", { name: `${fmtDayDateY("2026-11-30")}, 2h by 1 person` })).toHaveClass("lv1");
        expect(screen.getByRole("button", { name: `${fmtDayDateY("2026-11-30")}, 2h by 1 person` })).not.toHaveClass("off");
        // time off only: yellow
        const away = screen.getByRole("button", { name: `${fmtDayDateY("2026-12-03")}, no hours, 2 on time off` });
        expect(away).toHaveClass("off");
        expect(away.className).not.toMatch(/lv\d/);
        expect(screen.getByRole("button", { name: `${fmtDayDateY("2026-12-25")}, Christmas, no hours` })).toHaveClass("holiday");
        expect(within(busiest.closest(".cc-year") as HTMLElement).getAllByRole("button", { name: /^Open / })).toHaveLength(12);
        expect(screen.getByText("Busiest day").parentElement).toHaveTextContent("16h");
    });

    it("says which year it shows, and goes back to this year", async () => {
        renderApp("/company/calendar", rana, ...handlers);
        expect(await screen.findByText("2026", { selector: ".cc-period" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "This year" })).toBeNull();
        await userEvent.click(screen.getByRole("button", { name: "Previous year" }));
        expect(await screen.findByText("2025", { selector: ".cc-period" })).toBeInTheDocument();
        await userEvent.click(screen.getByRole("button", { name: "This year" }));
        expect(await screen.findByText("2026", { selector: ".cc-period" })).toBeInTheDocument();
    });

    it("opens a month on its own, with Add holiday for whoever sets the working time", async () => {
        renderApp("/company/calendar", rana, ...handlers);
        await userEvent.click(await screen.findByRole("button", { name: "Open December" }));
        expect(await screen.findByRole("button", { name: "Add holiday" })).toBeInTheDocument();
        expect(screen.getByText("December 2026", { selector: ".cc-period" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Christmas" })).toBeInTheDocument();
    });

    it("opens the holiday ?holiday= names on its month, in its window for those who set holidays", async () => {
        renderApp("/company/calendar?holiday=4", rana, ...handlers);
        expect(await screen.findByText("December 2026", { selector: ".cc-period" })).toBeInTheDocument();
        expect(await screen.findByRole("dialog", { name: /holiday/i })).toBeInTheDocument();
        expect(screen.getByDisplayValue("Christmas")).toBeInTheDocument();
    });

    it("moves to the month of a holiday that isn't known, leaving the year", async () => {
        renderApp("/company/calendar?holiday=99", rana, ...handlers);
        expect(await screen.findByText("2026", { selector: ".cc-period" })).toBeInTheDocument();
        expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("opens a day as the project Timeline does, across every project, with who was on time off", async () => {
        renderApp("/company/calendar?month=2026-12", rana, ...handlers);
        await userEvent.click(await screen.findByRole("button", { name: `${fmtDayDateY("2026-12-01")}, 16h by 3 people, 1 on time off` }));
        const dialog = await screen.findByRole("dialog", { name: fmtDayDateY("2026-12-01") });
        expect(await within(dialog).findByText("How the day moved")).toBeInTheDocument();
        expect(within(dialog).getByText(/logged by 1 person across 1 department/)).toBeInTheDocument();
        // a card per entry, naming its person and project, in the department's lane
        const cards = dialog.querySelectorAll(".ds-card");
        expect(cards).toHaveLength(2);
        expect(cards[0]).toHaveTextContent("Kitchen plans");
        expect(cards[0]).toHaveTextContent("Maya Aoun · Villa Kadmous");
        expect(cards[1]).toHaveTextContent("No description");
        expect(within(dialog).getAllByText("Interior").length).toBeGreaterThan(0);
        expect(within(dialog).getByLabelText("On time off")).toHaveTextContent("1 person on time off: Georges Rahme (Structure)");
        // the days with work, time off or a holiday either side
        expect(within(dialog).getByRole("button", { name: "Previous day with activity" })).toBeEnabled();
        expect(within(dialog).getByRole("button", { name: "Next day with activity" })).toBeEnabled();
    });

});

describe("shadeOf", () => {
    it("is 0 without hours, and 1 to 4 by the share of the busiest day", () => {
        expect(shadeOf(0, 600)).toBe(0);
        expect(shadeOf(60, 600)).toBe(1);
        expect(shadeOf(300, 600)).toBe(2);
        expect(shadeOf(420, 600)).toBe(3);
        expect(shadeOf(600, 600)).toBe(4);
    });
});
