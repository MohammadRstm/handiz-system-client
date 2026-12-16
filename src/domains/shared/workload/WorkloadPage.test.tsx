import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { personas } from "@/test/personas";
import { renderApp } from "@/test/renderApp";
import type { Workload, WorkloadPerson, WorkloadSign } from "./workloadApi";

// Tuesday 15 December 2026, 9 AM in Beirut
beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-15T07:00:00Z"));
});
afterEach(() => vi.useRealTimers());

const basis = { method: "Each person's level comes from stated rules.", assumptions: ["Room rank 1 has the most room."], leftOut: ["Pay: never part of workload."] };

const sign = (kind: WorkloadSign["kind"], fact: string, rule: string, hard = false): WorkloadSign => ({ kind, hard, fact, rule });

const person = (userId: number, name: string, extra: Partial<WorkloadPerson> = {}): WorkloadPerson => ({
    userId, name, photoFileId: null, teamId: 1, department: "Architecture", level: "steady", roomRank: 2,
    hours: { loggedMinutes: 9600, availableMinutes: 9600, overtimeMinutes: 0, pace: 1 },
    projects: [], requirements: { overdue: 0, dueSoon: 0, nextDeadline: null }, meetings: { count: 0, minutes: 0 },
    away: null, signs: [], room: [], caveats: [], ...extra,
});

const karim = person(4, "Karim Nassar", {
    level: "overloaded", roomRank: 3,
    hours: { loggedMinutes: 11_520, availableMinutes: 9600, overtimeMinutes: 1920, pace: 1.2 },
    projects: [{ projectId: 31, title: "Alpha Tower", status: "active", targetDate: "2026-12-20", due: true, minutes: 1200 }],
    requirements: { overdue: 1, dueSoon: 3, nextDeadline: "2026-12-18" },
    meetings: { count: 2, minutes: 90 },
    signs: [
        sign("overtime", "32h of overtime in the last 4 weeks.", "12h or more of overtime in the last 4 weeks (a hard sign: overloaded on its own)", true),
        sign("overdue", "One requirement assigned to them is past its deadline.", "a requirement assigned to them past its deadline"),
    ],
});
const lina = person(6, "Lina Haddad", {
    level: "has_room", roomRank: 1, department: "Interiors", teamId: 2,
    hours: { loggedMinutes: 3600, availableMinutes: 9600, overtimeMinutes: 0, pace: 0.375 },
    room: [sign("under_hours", "Logged 60h of the 160h there were to log in the last 4 weeks.", "under 80% of the hours there were to log")],
});

const workload = (people: WorkloadPerson[], domain = "design"): Workload => ({
    domain, today: "2026-12-15", hoursFrom: domain === "design" ? "2026-11-18" : null, hoursTo: domain === "design" ? "2026-12-15" : null, aheadTo: "2026-12-28",
    counts: {
        overloaded: people.filter((p) => p.level === "overloaded").length, busy: people.filter((p) => p.level === "busy").length,
        steady: people.filter((p) => p.level === "steady").length, hasRoom: people.filter((p) => p.level === "has_room").length,
    },
    people, basis,
});

const teams = http.get("/api/teams", () => HttpResponse.json([
    { id: 1, name: "Architecture", domain: "design", memberCount: 4 },
    { id: 2, name: "Interiors", domain: "design", memberCount: 3 },
    { id: 9, name: "Site crew", domain: "execution", memberCount: 5 },
]));

const rowOf = async (name: string) => within((await screen.findByRole("row", { name })) as HTMLElement);

describe("Workload", () => {
    it("shows each person's level with the facts behind it, most loaded first, and no money", async () => {
        renderApp("/design/overview/workload", personas.designAdmin, teams,
            http.get("/api/reports/workload/design", () => HttpResponse.json(workload([karim, lina]))));
        expect(await screen.findByRole("heading", { name: "Workload" })).toBeInTheDocument();
        expect(await screen.findByText("Hours from Nov 18 to Dec 15, and what is ahead up to Dec 28")).toBeInTheDocument();

        const k = await rowOf("Karim Nassar");
        expect(k.getByText("Overloaded")).toBeInTheDocument();
        expect(k.getByText("32h of overtime in the last 4 weeks.")).toBeInTheDocument();
        expect(k.getByText("One requirement assigned to them is past its deadline.")).toBeInTheDocument();
        expect(k.getByText("1 overdue · 3 due")).toBeInTheDocument();
        expect(k.getByText("2 · 1h 30m")).toBeInTheDocument();

        const l = await rowOf("Lina Haddad");
        expect(l.getByText("Has room")).toBeInTheDocument();
        expect(l.getByText("Logged 60h of the 160h there were to log in the last 4 weeks.")).toBeInTheDocument();
        expect(l.getByText("1")).toBeInTheDocument();

        const rows = screen.getAllByRole("row").map((r) => r.getAttribute("aria-label")).filter(Boolean);
        expect(rows).toEqual(["Karim Nassar", "Lina Haddad"]);
        expect(screen.getByRole("note", { name: "How workload is worked out" })).toHaveTextContent("Pay: never part of workload.");
        expect(document.body.textContent).not.toMatch(/\$|salary|USD|LBP/i);
    });

    it("opens a person onto each rule and their projects", async () => {
        renderApp("/design/overview/workload", personas.designAdmin, teams,
            http.get("/api/reports/workload/design", () => HttpResponse.json(workload([karim]))));
        await userEvent.click(await screen.findByRole("button", { name: "Show Karim Nassar's details" }));
        const why = within(screen.getByRole("list", { name: "Why Karim Nassar is overloaded" }));
        expect(why.getByText(/12h or more of overtime in the last 4 weeks/)).toBeInTheDocument();
        const projects = within(screen.getByRole("table", { name: "Karim Nassar's projects" }));
        expect(projects.getByText("Alpha Tower")).toBeInTheDocument();
        expect(projects.getByText("Dec 20")).toBeInTheDocument();
        expect(projects.getByText("20h")).toBeInTheDocument();
    });

    it("narrows to one department", async () => {
        const asked: (string | null)[] = [];
        renderApp("/design/overview/workload", personas.designAdmin, teams,
            http.get("/api/reports/workload/design", ({ request }) => {
                const teamId = new URL(request.url).searchParams.get("teamId");
                asked.push(teamId);
                return HttpResponse.json(workload(teamId === "2" ? [lina] : [karim, lina]));
            }));
        await rowOf("Karim Nassar");
        await userEvent.click(screen.getByRole("button", { name: "Department" }));
        await userEvent.click(await screen.findByRole("option", { name: "Interiors" }));
        await rowOf("Lina Haddad");
        expect(screen.queryByRole("row", { name: "Karim Nassar" })).not.toBeInTheDocument();
        expect(asked).toEqual([null, "2"]);
        // only the business's own departments are offered
        await userEvent.click(screen.getByRole("button", { name: "Department" }));
        expect(screen.queryByRole("option", { name: "Site crew" })).not.toBeInTheDocument();
    });

    it("reads site staff by their sites, with no hours", async () => {
        const fadi = person(11, "Fadi Mansour", {
            level: "overloaded", roomRank: 2, department: null, teamId: null, hours: null,
            projects: [1, 2, 3, 4].map((n) => ({ projectId: n, title: `Site ${n}`, status: "active" as const, targetDate: null, due: false, minutes: null })),
            signs: [sign("many_sites", "Oversees 4 active sites.", "4 or more active sites (a hard sign: overloaded on its own)", true)],
        });
        renderApp("/execution/overview/workload", personas.executionAdmin, teams,
            http.get("/api/reports/workload/execution", () => HttpResponse.json(workload([fadi], "execution"))));
        expect(await screen.findByText("Site staff by the sites they oversee, and what is ahead up to Dec 28")).toBeInTheDocument();
        const f = await rowOf("Fadi Mansour");
        expect(f.getByText("Oversees 4 active sites.")).toBeInTheDocument();
        expect(f.getByText("4")).toBeInTheDocument();
        expect(screen.queryByRole("columnheader", { name: "Logged" })).not.toBeInTheDocument();
        expect(screen.getByRole("columnheader", { name: "Active sites" })).toBeInTheDocument();
        // Execution's own departments, never Design's
        await userEvent.click(screen.getByRole("button", { name: "Department" }));
        expect(await screen.findByRole("option", { name: "Site crew" })).toBeInTheDocument();
        expect(screen.queryByRole("option", { name: "Interiors" })).not.toBeInTheDocument();
        expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute("href", "/execution/overview");
    });

    it("says so when there is nobody to read", async () => {
        renderApp("/design/overview/workload", personas.designAdmin, teams,
            http.get("/api/reports/workload/design", () => HttpResponse.json(workload([]))));
        expect(await screen.findByText("Nobody to show")).toBeInTheDocument();
    });

    it("shows the API's error when the workload can't load", async () => {
        renderApp("/design/overview/workload", personas.designAdmin, teams,
            http.get("/api/reports/workload/design", () => HttpResponse.json({ type: "server", code: "server_error", message: "Something went wrong." }, { status: 500 })));
        expect(await screen.findByText(/couldn't load the workload/i)).toBeInTheDocument();
    });
});
