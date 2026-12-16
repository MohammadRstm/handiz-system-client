import { render } from "@testing-library/react";
import { http, HttpResponse, type RequestHandler } from "msw";
import App from "@/App";
import type { CurrentUser } from "@/api/types";
import { tokenStore } from "@/api/tokenStore";
import { nextCodeHandler } from "./fixtures";
import { projectTypesHandler } from "./fixtures/projectTypes";
import { work } from "./fixtures/work";
import { server } from "./server";

/** Someone's own work when they have logged none: what an admin's projects page shows them unless a test says more. */
const nothingLogged = [
    http.get("/api/me/projects", () => HttpResponse.json([])),
    http.get("/api/me/projects/:id/work", ({ params }) => HttpResponse.json({
        ...work.projectWork, projectId: Number(params.id), myMinutes: 0, myOvertimeMinutes: 0, myEntries: 0, myThisWeekMinutes: 0, recent: [],
        weekly: work.projectWork.weekly.map((w) => ({ ...w, minutes: 0 })),
    })),
    http.get("/api/me/work-summary", () => HttpResponse.json({
        ...work.summary, todayMinutes: 0, thisWeekMinutes: 0, lastWeekMinutes: 0, week: work.summary.week.map((d) => ({ ...d, minutes: 0 })),
    })),
    http.get("/api/me/day", ({ request }) => HttpResponse.json({
        ...work.day, date: new URL(request.url).searchParams.get("date"), entries: [], meetings: [], loggedMinutes: 0, overtimeMinutes: 0,
    })),
    http.get("/api/me/schedule", ({ request }) => HttpResponse.json({ ...work.schedule, day: { ...work.schedule.day, date: new URL(request.url).searchParams.get("date") } })),
    http.get("/api/me/overtime", () => HttpResponse.json({ ...work.overtime, overtimeMinutes: 0, madeUpMinutes: 0, paidMinutes: 0, entries: 0, days: [] })),
    http.get("/api/me/hours", () => HttpResponse.json({ ...work.hours, applies: false, months: [], totalMonths: 0 })),
    http.get("/api/domain-settings/:domain", () => HttpResponse.json(work.settings)),
    // nobody has asked for time off, and nobody is away, unless a test says so
    http.get("/api/me/time-off", () => HttpResponse.json([])),
    http.get("/api/time-off/away", () => HttpResponse.json([])),
    // nobody has asked for a salary advance, and anyone may, unless a test says so
    http.get("/api/me/salary-advances", () => HttpResponse.json({ canAsk: true, cannotAskBecause: null, currency: "USD", items: [] })),
];

/** The app's own look: no company has set its own. */
export const DEFAULT_LOOK = { theme: "default", orbStyle: "colour", signInPictureFileId: null, backgroundMarkFileId: null } as const;

/** The API calls every signed-in page makes (settings, branding, badges, counts), answered with calm defaults. */
export const shellHandlers = [
    // the project form asks for its suggested code
    nextCodeHandler,
    // and for the types a project can be given
    projectTypesHandler,
    // the app goes by the company's name, as it does in production, with the app's own look
    http.get("/api/company/branding", () => HttpResponse.json({ name: "ID InDetails", hasLogo: false, logoFileId: null, supportWhatsApp: "96171317958", look: DEFAULT_LOOK })),
    http.get("/api/company/settings", () => HttpResponse.json({
        isSetUp: true, name: "ID-Indetails", address: null, website: null, logoFileId: null,
        timeZone: "Asia/Beirut", weekStart: 1, use24HourTime: false, defaultCurrency: "USD", updatedAt: null, branding: DEFAULT_LOOK,
    })),
    http.get("/api/notifications/unread-count", () => HttpResponse.json({ unread: 0 })),
    http.get("/api/messages/badge", () => HttpResponse.json({ unread: 0, mention: false })),
    // the client portal's bell is empty, and its projects come from the sign-in until a test serves /me
    http.get("/api/portal/notifications/unread-count", () => HttpResponse.json({ unread: 0 })),
    http.get("/api/portal/me", () => HttpResponse.json({ type: "not_found", code: "not_found", message: "Not found." }, { status: 404 })),
    // nobody takes part in a project's discussion unless a test says so
    http.get("/api/projects/:id/portal/discussion", () => HttpResponse.json({ type: "not_found", code: "not_found", message: "Not found." }, { status: 404 })),
    http.get("/api/portal/projects/:id/discussion", () => HttpResponse.json({ type: "not_found", code: "not_found", message: "Not found." }, { status: 404 })),
    // a project has no cost budget unless a test says so (its Financials tab asks for it)
    http.get("/api/projects/:id/budget", ({ params }) => HttpResponse.json({
        projectId: Number(params.id), domain: "design", current: null, lines: [], uncovered: 0, unconverted: [], history: [],
    })),
    http.get("/api/search/counts", () => HttpResponse.json({ projects: 7, clients: 5, people: 9 })),
    http.get("/api/projects", () => HttpResponse.json({ items: [], page: 1, pageSize: 1, totalCount: 7 })),
    http.get("/api/clients", () => HttpResponse.json({ items: [], page: 1, pageSize: 1, totalCount: 5 })),
    http.get("/api/employees", () => HttpResponse.json({ items: [], page: 1, pageSize: 1, totalCount: 9 })),
    http.get("/api/company/overview", () => HttpResponse.json({ netProfit: 12000, domains: [] })),
    // no company holidays unless a test sets some (the company calendar and the staff calendar show them)
    http.get("/api/holidays", () => HttpResponse.json([])),
    // Proton is off unless a test switches it on, so its blob stays out of the way
    http.get("/api/proton/usage", () => HttpResponse.json({
        month: "2026-10-01", available: false, questionsAllowed: 300, questionsUsed: 0, questionsRemaining: 300, usedPct: 0, companyLimitReached: false,
    })),
    // Proton has nothing to offer unless a test says so
    http.post("/api/proton/offers/next", () => HttpResponse.json({ offer: null })),
    // nor anything it keeps track of on the person's Calendar
    http.get("/api/proton/follow-ups/calendar", () => HttpResponse.json({ commitments: [], scheduled: [] })),
    ...nothingLogged,
];

/**
 * Renders the whole app at `path`, signed in as `user` (or signed out when null): the refresh cookie
 * "restores" that session, as it would in the browser. `handlers` answer the page's own calls, and win
 * over the shell's defaults.
 */
export function renderApp(path: string, user: CurrentUser | null, ...handlers: RequestHandler[]) {
    tokenStore.set(null);
    window.history.replaceState(null, "", path);
    server.use(
        ...shellHandlers,
        http.post("/api/auth/refresh", () => user
            ? HttpResponse.json({ accessToken: "test-token", accessTokenExpiresAt: "2030-01-01T00:00:00Z", user })
            : HttpResponse.json({ type: "authentication", code: "refresh_token_invalid", message: "No session." }, { status: 401 })),
        http.get("/api/auth/me", () => user
            ? HttpResponse.json(user)
            : HttpResponse.json({ type: "authentication", code: "unauthenticated", message: "Sign in." }, { status: 401 })),
    );
    // server.use puts the newest handlers first, so these win over the shell's.
    if (handlers.length) server.use(...handlers);
    return render(<App />);
}
