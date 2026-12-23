import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fmtDur } from "@/shared/format/time";
import { madeUpHandler, work, workHandlers } from "@/test/fixtures/work";
import { personas } from "@/test/personas";
import { renderApp } from "@/test/renderApp";

const sarah = personas.designEmployee;

// Wednesday 30 September 2026, noon in Beirut: after every entry in the fixtures
beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-30T09:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("My work (Design)", () => {
    it("adds up their work and lists it day by day", async () => {
        renderApp("/design/my-work", sarah, ...workHandlers);
        expect(await screen.findByText(`avg ${fmtDur(work.summary.totalMinutes / work.summary.entryCount)}`)).toBeInTheDocument();
        expect(await screen.findByRole("heading", { name: "Yesterday" })).toBeInTheDocument();
        expect(screen.getAllByText(work.entries.items[0].description).length).toBeGreaterThan(0);
    });

    it("marks each entry with its project's colour on its left edge", async () => {
        renderApp("/design/my-work", sarah, ...workHandlers);
        const first = work.entries.items[0];
        await screen.findByRole("heading", { name: "Yesterday" });
        const row = screen.getAllByText(first.description).map((el) => el.closest<HTMLElement>(".entry")).find((el) => el != null);
        expect(row).toHaveClass("pc");
        expect(row?.style.getPropertyValue("--pc")).toBe(first.project.tint);
    });

    it("narrows the list to the project in the link", async () => {
        const asked: string[] = [];
        const projectId = work.entries.items[0].project.id;
        renderApp(`/design/my-work?project=${projectId}`, sarah,
            http.get("/api/me/work-entries", ({ request }) => {
                asked.push(new URL(request.url).searchParams.get("projectId") ?? "");
                return HttpResponse.json(work.entries);
            }),
            ...workHandlers);
        await waitFor(() => expect(asked).toContain(String(projectId)));
    });

    it("edits and deletes an entry from the list, with Undo on the toast", async () => {
        const sent: string[] = [];
        const first = work.entries.items[0];
        renderApp("/design/my-work", sarah,
            http.delete("/api/work-entries/:id", ({ params }) => { sent.push(`delete ${params.id}`); return new HttpResponse(null, { status: 204 }); }),
            http.post("/api/work-entries/:id/restore", ({ params }) => { sent.push(`restore ${params.id}`); return HttpResponse.json(first); }),
            ...workHandlers);
        // yesterday has two entries with this description; a day's entries run in time order, so the latest is its last
        const row = () => {
            const day = screen.getByRole("heading", { name: "Yesterday" }).closest(".day-card") as HTMLElement;
            return within(day).getAllByText(first.description).map((el) => el.closest(".entry")).filter((el) => el != null).at(-1) as HTMLElement;
        };
        await screen.findByRole("heading", { name: "Yesterday" });

        await userEvent.click(within(row()).getByRole("button", { name: "Entry actions" }));
        await userEvent.click(await screen.findByRole("button", { name: "Edit entry" }));
        // an old log keeps its day: no days to pick from, only the one it is on
        expect(await screen.findByText("Logged on")).toBeInTheDocument();
        const editing = screen.getByRole("dialog", { name: "Edit work entry" });
        expect(within(editing).queryByText("What day to log?")).toBeNull();
        await userEvent.keyboard("{Escape}");
        await waitFor(() => expect(screen.queryByRole("dialog", { name: "Edit work entry" })).toBeNull());

        await userEvent.click(within(row()).getByRole("button", { name: "Entry actions" }));
        await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
        await waitFor(() => expect(sent).toEqual([`delete ${first.id}`]));
        const toast = (await screen.findByText("Entry deleted")).closest(".toast") as HTMLElement;
        await userEvent.click(within(toast).getByRole("button", { name: "Undo" }));
        await waitFor(() => expect(sent).toEqual([`delete ${first.id}`, `restore ${first.id}`]));
    });

    it("pages the profile's Recent work ten at a time, with Edit and Delete on each entry", async () => {
        const asked: string[] = [];
        renderApp("/design/profile", sarah,
            http.get("/api/me/work-entries", ({ request }) => {
                const q = new URL(request.url).searchParams;
                asked.push(`${q.get("page")}/${q.get("pageSize")}${q.get("from") ? ` ${q.get("from")}..${q.get("to")}` : ""}`);
                return HttpResponse.json({ ...work.entries, items: work.entries.items.slice(0, 10), totalCount: 25 });
            }),
            ...workHandlers);
        await waitFor(() => expect(asked).toContain("1/10"));
        expect((await screen.findAllByRole("button", { name: "Entry actions" })).length).toBeGreaterThan(0);
        expect(screen.getByText("Overtime", { selector: ".kpi-label" })).toBeInTheDocument();
        await userEvent.click(screen.getByRole("button", { name: "2" }));
        await waitFor(() => expect(asked).toContain("2/10"));

        // a day picked: that day's entries, from the first page
        await userEvent.type(screen.getByLabelText("Find a day"), "Sep 29, 2026");
        await userEvent.tab();
        await waitFor(() => expect(asked).toContain("1/10 2026-09-29..2026-09-29"));
        await userEvent.click(screen.getByRole("button", { name: "All days" }));
        await waitFor(() => expect(screen.queryByRole("button", { name: "All days" })).not.toBeInTheDocument());
        expect(screen.getByLabelText("Find a day")).toHaveValue("");
    });

    it("opens Log work on a day of the activity squares", async () => {
        renderApp("/design/my-work", sarah, ...workHandlers);
        await userEvent.click(await screen.findByRole("button", { name: /^Wed, Sep 30:/ }));
        const dialog = await screen.findByRole("dialog", { name: /log work/i });
        // on that day, which isn't picked again
        expect(within(dialog).getByText("Wednesday, September 30, 2026")).toBeInTheDocument();
        expect(within(dialog).queryByText("What day to log?")).toBeNull();
    });

    it("marks a short day as made up, and gives a made-up day with nothing logged a card of its own", async () => {
        renderApp("/design/my-work", sarah, madeUpHandler,
            http.get("/api/me/work-summary", () => HttpResponse.json({
                ...work.summary, overtime: { allTime: { loggedMinutes: 900, madeUpMinutes: 600, realMinutes: 300 }, thisMonth: { loggedMinutes: 600, madeUpMinutes: 600, realMinutes: 0 } },
            })),
            ...workHandlers);
        const empty = (await screen.findByText("Friday, September 18, 2026")).closest(".day-card") as HTMLElement;
        expect(within(empty).getByText("Nothing logged of 7h 00m")).toBeInTheDocument();
        expect(within(empty).getByText("Made up 7h 00m")).toBeInTheDocument();
        expect(screen.getByText("10h made up")).toBeInTheDocument();

        const thursday = screen.getByText(/^Thursday, September 24, 2026/).closest(".day-card") as HTMLElement;
        expect(within(thursday).getByText("Made up 1h 00m")).toBeInTheDocument();
        expect(within(thursday).getByText("Missing 5h 00m")).toBeInTheDocument();

        await userEvent.click(within(empty).getByRole("button", { name: /Open the work that made it up/ }));
        expect(await screen.findByRole("dialog", { name: "What made up Fri, Sep 18" })).toBeInTheDocument();
    });

    it("leaves made-up hours out of a search, which shows only part of a day", async () => {
        renderApp("/design/my-work", sarah, madeUpHandler, ...workHandlers);
        await screen.findByText("Friday, September 18, 2026");
        await userEvent.type(screen.getByPlaceholderText("Search your work"), "ceiling");
        await waitFor(() => expect(screen.queryByText("Friday, September 18, 2026")).toBeNull());
        expect(screen.queryByText(/^Made up/)).toBeNull();
    });

    it("shows the week as a calendar", async () => {
        renderApp("/design/my-work", sarah, ...workHandlers);
        await userEvent.click(await screen.findByRole("tab", { name: "Week" }));
        expect(await screen.findByText("Week of Sep 28, 2026")).toBeInTheDocument();
        await userEvent.click(screen.getByRole("button", { name: "Previous week" }));
        expect(await screen.findByText("Week of Sep 21, 2026")).toBeInTheDocument();
    });
});

describe("the hours an employee owes", () => {
    it("are an alert on Home, folded with the others above the week until opened", async () => {
        renderApp("/design/log-hours", sarah, ...workHandlers);
        const toggle = await screen.findByRole("button", { name: /^Alert/ });
        expect(toggle).toHaveAttribute("aria-expanded", "false");
        expect(screen.queryByText(/August 2026 closed .* short\./)).not.toBeInTheDocument();
        // the alerts come first, above the week
        expect(toggle.compareDocumentPosition(await screen.findByText("Your week so far")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

        await userEvent.click(toggle);
        // August closed short in the fixture: said in hours only, since employees don't see their pay
        expect(await screen.findByText(/August 2026 closed .* short\./)).toBeInTheDocument();
        expect(screen.getByText("Unless it's excused, the month stays marked short.", { exact: false })).toBeInTheDocument();
        expect(screen.queryByText(/salary/)).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /pay/i })).not.toBeInTheDocument();
    });

    it("are on their profile's hours balance, with time off in the excused column's note", async () => {
        const [first, ...rest] = work.hours.months;
        const off = { requestId: 5, firstDay: "2026-09-14", lastDay: "2026-09-15", isPaid: true, days: ["2026-09-14", "2026-09-15"] };
        renderApp("/design/profile", sarah,
            http.get("/api/me/hours", () => HttpResponse.json({ ...work.hours, months: [{ ...first, timeOff: [off] }, ...rest] })),
            ...workHandlers);
        const toggle = await screen.findByRole("button", { name: /^Hours balance/ });
        // folded at first: this month's standing only
        expect(toggle).toHaveAttribute("aria-expanded", "false");
        expect(toggle.closest(".panel")!.querySelector("table")).toBeNull();
        await userEvent.click(toggle);
        expect(toggle).toHaveAttribute("aria-expanded", "true");
        const cell = toggle.closest(".panel")!.querySelector("td[title]");
        expect(cell).toHaveAttribute("title", expect.stringContaining("Time off Sep 14–Sep 15 · 2 days"));
    });
});
