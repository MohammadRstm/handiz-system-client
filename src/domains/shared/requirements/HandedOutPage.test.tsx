import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { personas } from "@/test/personas";
import { renderApp } from "@/test/renderApp";
import type { HandedOut, HandedOutItem } from "./requirementsApi";

// Tuesday 15 December 2026, 9 AM in Beirut
beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-15T07:00:00Z"));
});
afterEach(() => vi.useRealTimers());

const project = { id: 31, title: "Villa Mounir", icon: "home", tint: "blue", status: "active" as const };
const sarah = { id: 4, name: "Sarah Haddad" };
const rami = { id: 5, name: "Rami Khoury" };

const item = (id: number, text: string, extra: Partial<HandedOutItem> = {}): HandedOutItem => ({
    id, text, deadline: null, state: "open", daysLeft: null, project, domain: "design", assignees: [sarah],
    addedAt: "2026-12-01T09:00:00Z", doneAt: null, doneBy: null, ...extra,
});

const work = (items: HandedOutItem[]): HandedOut => ({
    today: "2026-12-15", days: 14, items,
    open: items.filter((i) => i.state !== "done").length,
    overdue: items.filter((i) => i.state === "overdue").length,
    dueSoon: items.filter((i) => i.state === "due_soon").length,
    done: items.filter((i) => i.state === "done").length,
    projects: 1,
});

const late = item(1, "Concept plans", { deadline: "2026-12-11", state: "overdue", daysLeft: -4 });
const soon = item(2, "Facade drawings", { deadline: "2026-12-18", state: "due_soon", daysLeft: 3, assignees: [rami] });
const open = item(3, "Elevations", { deadline: "2027-01-20", state: "open", daysLeft: 36, assignees: [sarah, rami] });
const done = item(4, "Site survey", { state: "done", doneAt: "2026-12-13T10:00:00Z", doneBy: "Rami Khoury", assignees: [rami] });

describe("Handed out", () => {
    it("shows the work handed out late first, with who has it and where it stands, as the API puts it", async () => {
        let asked: string | null = null;
        renderApp("/design/overview/handed-out", personas.designAdmin,
            http.get("/api/me/handed-out", ({ request }) => {
                asked = new URL(request.url).searchParams.get("domain");
                return HttpResponse.json(work([late, soon, open, done]));
            }));

        const lateList = within(await screen.findByRole("region", { name: "Late" }));
        expect(asked).toBe("design");
        expect(lateList.getByText("Concept plans")).toBeInTheDocument();
        expect(lateList.getByText("Overdue · Dec 11 · 4d late")).toBeInTheDocument();
        expect(lateList.getByText("Sarah Haddad")).toBeInTheDocument();

        const soonList = within(screen.getByRole("region", { name: "Due soon" }));
        expect(soonList.getByText("Due Dec 18 · 3d")).toBeInTheDocument();
        expect(within(screen.getByRole("region", { name: "Open" })).getByText("Sarah Haddad, Rami Khoury")).toBeInTheDocument();
        expect(within(screen.getByRole("region", { name: "Done in the last 14 days" })).getByText("Done Dec 13 by Rami Khoury")).toBeInTheDocument();
    });

    it("opens a piece of work on its project's Requirements", async () => {
        renderApp("/design/overview/handed-out", personas.designAdmin,
            http.get("/api/me/handed-out", () => HttpResponse.json(work([late]))),
            http.get("/api/projects/31", () => HttpResponse.json({}, { status: 404 })));

        await userEvent.click(await screen.findByRole("link", { name: "Concept plans" }));
        expect(window.location.pathname).toBe("/design/projects/31");
        expect(window.location.search).toBe("?tab=requirements");
    });

    it("says when nothing was handed out", async () => {
        renderApp("/design/overview/handed-out", personas.designAdmin,
            http.get("/api/me/handed-out", () => HttpResponse.json(work([]))));

        expect(await screen.findByText("Nothing handed out")).toBeInTheDocument();
    });
});
