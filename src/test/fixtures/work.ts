import { http, HttpResponse } from "msw";
import type { Paged, Schemas } from "@/api/types";
import type { MadeUpBy, MyShortDays } from "@/domains/design/work/workApi";
import dayJson from "./work/day.json";
import entriesJson from "./work/entries.json";
import hoursJson from "./work/hours.json";
import myProjectsJson from "./work/myProjects.json";
import overtimeJson from "./work/overtime.json";
import previewJson from "./work/preview.json";
import projectJson from "./work/project.json";
import projectWorkJson from "./work/projectWork.json";
import requirementsJson from "./work/requirements.json";
import scheduleJson from "./work/schedule.json";
import settingsJson from "./work/settings.json";
import summaryJson from "./work/summary.json";

/*
 * A Design employee's own work, captured from the seeded development API as Sarah: her projects, her
 * Monday 28 September 2026 (five entries, 9:10 AM to 6 PM), that day's schedule and the domain settings.
 */

export const work = {
    myProjects: myProjectsJson as unknown as Schemas["MyProjectResponse"][],
    summary: summaryJson as unknown as Schemas["WorkSummaryResponse"],
    day: dayJson as unknown as Schemas["MyDayResponse"],
    schedule: scheduleJson as unknown as Schemas["MyScheduleResponse"],
    overtime: overtimeJson as unknown as Schemas["MyOvertimeResponse"],
    settings: settingsJson as unknown as Schemas["DomainSettingsResponse"],
    projectWork: projectWorkJson as unknown as Schemas["MyProjectWorkResponse"],
    project: projectJson as unknown as Schemas["ProjectResponse"],
    hours: hoursJson as unknown as Schemas["MyHoursResponse"],
    preview: previewJson as unknown as Schemas["OvertimePreviewResponse"],
    /** Her entries from 21 to 30 September. */
    entries: entriesJson as unknown as Paged<Schemas["WorkEntryResponse"]>,
    requirements: requirementsJson as unknown as Schemas["MyRequirementsResponse"],
};

/** The fixture's day, or an empty one for any other date. */
const dayOf = (date: string | null) => (date === work.day.date ? work.day : { ...work.day, date, entries: [], meetings: [], loggedMinutes: 0, overtimeMinutes: 0 });

const by = (workEntryId: number, day: string, minutes: number): MadeUpBy => ({
    workEntryId, projectTitle: "Harbour offices", projectIcon: null, projectTint: "#2F6FEB", description: `Extra drawings ${workEntryId}`,
    startedAt: `${day}T07:00:00Z`, endedAt: `${day}T12:00:00Z`, minutes,
});

/**
 * September with its missing hours made up by later overtime: Friday 18 (nothing logged) by two entries, Monday 21
 * (5 of 7 hours) by one, and Thursday 24 only in part.
 */
export const madeUpSeptember: MyShortDays = {
    month: "2026-09-01", inProgress: true, applies: true, missingMinutes: 300, missingDays: 1, madeUpDays: 2,
    days: [
        { date: "2026-09-18", expectedMinutes: 420, workedMinutes: 0, breakMinutes: 0, shortMinutes: 420, excusedMinutes: 0, madeUpMinutes: 420, missingMinutes: 0, madeUpBy: [by(91, "2026-09-19", 300), by(92, "2026-09-20", 120)] },
        { date: "2026-09-21", expectedMinutes: 420, workedMinutes: 300, breakMinutes: 0, shortMinutes: 120, excusedMinutes: 0, madeUpMinutes: 120, missingMinutes: 0, madeUpBy: [by(92, "2026-09-20", 120)] },
        { date: "2026-09-24", expectedMinutes: 420, workedMinutes: 60, breakMinutes: 0, shortMinutes: 360, excusedMinutes: 0, madeUpMinutes: 60, missingMinutes: 300, madeUpBy: [by(92, "2026-09-20", 60)] },
    ],
};

/** The short days of {@link madeUpSeptember}, and none in any other month. */
export const madeUpHandler = http.get("/api/me/short-days", ({ request }) => {
    const month = new URL(request.url).searchParams.get("month") ?? "2026-09";
    return HttpResponse.json(month === "2026-09" ? madeUpSeptember : { ...madeUpSeptember, month: `${month}-01`, missingMinutes: 0, missingDays: 0, madeUpDays: 0, days: [] });
});

export const workHandlers = [
    http.get("/api/me/projects", () => HttpResponse.json(work.myProjects)),
    http.get("/api/me/projects/:id/work", () => HttpResponse.json(work.projectWork)),
    http.get("/api/me/work-summary", () => HttpResponse.json(work.summary)),
    http.get("/api/me/day", ({ request }) => HttpResponse.json(dayOf(new URL(request.url).searchParams.get("date")))),
    http.get("/api/me/schedule", ({ request }) => {
        const date = new URL(request.url).searchParams.get("date");
        return HttpResponse.json({ ...work.schedule, day: { ...work.schedule.day, date } });
    }),
    http.get("/api/me/overtime", () => HttpResponse.json(work.overtime)),
    http.get("/api/me/hours", () => HttpResponse.json(work.hours)),
    // September 2026 had two short days; any other month none
    http.get("/api/me/short-days", ({ request }) => {
        const month = new URL(request.url).searchParams.get("month") ?? "2026-09";
        return HttpResponse.json({
            month: `${month}-01`, inProgress: month === "2026-09", applies: true,
            ...(month === "2026-09" ? { missingMinutes: 540, missingDays: 2, madeUpDays: 0 } : { missingMinutes: 0, missingDays: 0, madeUpDays: 0 }),
            days: month === "2026-09" ? [
                { date: "2026-09-21", expectedMinutes: 420, workedMinutes: 300, breakMinutes: 0, shortMinutes: 120, excusedMinutes: 0, madeUpMinutes: 0, missingMinutes: 120, madeUpBy: [] },
                { date: "2026-09-24", expectedMinutes: 420, workedMinutes: 0, breakMinutes: 0, shortMinutes: 420, excusedMinutes: 0, madeUpMinutes: 0, missingMinutes: 420, madeUpBy: [] },
            ] : [],
        });
    }),
    http.get("/api/me/work-entries", () => HttpResponse.json(work.entries)),
    http.get("/api/me/requirements", () => HttpResponse.json(work.requirements)),
    http.post("/api/me/overtime-preview", () => HttpResponse.json(work.preview)),
    http.get("/api/domain-settings/:domain", () => HttpResponse.json(work.settings)),
    http.get("/api/projects/:id", () => HttpResponse.json(work.project)),
    http.get("/api/projects/:id/requirements", () => HttpResponse.json({ items: [], total: 0, done: 0, overdue: 0, progressPct: 0 })),
    http.get("/api/projects/:id/meetings", () => HttpResponse.json([])),
];
