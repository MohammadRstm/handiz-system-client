import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef } from "react";
import { useNavigate } from "react-router";
import type { Schemas } from "@/api/types";
import { P } from "@/app/permissions/codes";
import type { Domain, Permissions } from "@/app/permissions/permissions";
import { usePermissions } from "@/app/permissions/usePermissions";
import { canOpen, companyRoutes, leadsRoutes, socialRoutes, talentRoutes, websiteRoutes } from "@/app/routing/routeTable";
import { useArea } from "@/app/shell/useArea";
import { openLogWork, type LogWorkOptions } from "@/domains/design/work/logWorkStore";
import { setMessageSounds } from "@/domains/shared/messages/messageSounds";
import { markAssistantOpening, runOpener } from "@/shared/components/Overlays/assistantLayer";
import { isDay } from "@/shared/format/time";
import { setTheme } from "@/shared/theme";
import { chatOf, fillForm, isFormOpen, setDraft, type FormFill } from "./formFill";
import { placeOf } from "./formPlaces";
import { AREA_TARGETS, RECORDS } from "./records";
import type { SurfaceTarget } from "./surfaces";
import { SURFACES } from "./surfaces";
import { keepInView } from "./guidance/stepAside";
import { scrollToSpot, type SpotAsk } from "./spots";
import { inService, isServiceArea, type PageAsk, type PageQueryFn, type ProtonPageName } from "./targets/kit";

export type ProtonUiCommand = Schemas["ProtonUiCommand"];

/**
 * What a command turns into here: a route of this app, a window a page opens itself, the log work window, a
 * display choice, a refresh, or nothing at all.
 */
export type UiStep =
    | { kind: "go"; path: string; label: string }
    | { kind: "opener"; id: string; label: string }
    | { kind: "log_work"; label: string; options?: LogWorkOptions }
    /** `place`: where the form lives, opened first when it isn't open yet (null: the person can't open it here). */
    | { kind: "fill"; fill: FormFill; place: SurfaceTarget | null }
    | { kind: "draft"; path: string; chat: string; body: string; label: string }
    /** A part of the page the person is on, scrolled to without moving them. */
    | { kind: "spot"; ask: SpotAsk }
    | { kind: "theme"; theme: "light" | "dark" }
    | { kind: "sounds"; on: boolean }
    | { kind: "refresh" };

const DOMAINS: readonly Domain[] = ["design", "execution"];
/** A project page's tabs Proton may name; the page itself falls back to the person's first tab for one they don't have. */
const SECTIONS = {
    financials: "financials", payments: "payments", vos: "vos", insights: "insights", overview: "overview", analytics: "analytics", contributors: "contributors",
    requirements: "requirements", timeline: "timeline", meetings: "meetings", files: "files", portal: "portal", boa: "boa",
} as const;
/** The parts of the files and client portal tabs: their sections, and on the portal the client's access and the discussion. */
const FILE_PARTS = ["presentation", "model", "drawing"] as const;
const PORTAL_PARTS = [...FILE_PARTS, "access", "discussion"] as const;
/** The parts of an Execution site's Financials tab; ground labour is a view of its expenses part. */
const SITE_PARTS = ["overview", "payments", "accounts", "boqs", "supervision", "expenses", "labour", "staff"] as const;
/** The Financials page's tabs. */
const TABS = ["overview", "projects", "clients", "billing", "costs", "insights"] as const;
/** The Design Reports page's tabs; the page falls back to its overview for one the person doesn't have. */
const REPORT_TABS = ["overview", "projects", "people", "utilization", "money", "entries"] as const;
/** Social media analytics' tabs (each its own address) and the pocket money's; the pages fall back to their first. */
const SOCIAL_ANALYTICS_TABS = ["overview", "content", "audience", "publishing", "campaigns", "paid"] as const;
const POCKET_TABS = ["transactions"] as const;
/** Help's topics, as its own list names them. */
const HELP_TOPICS = ["start", "work", "projects", "clients", "billing", "people", "company", "website", "social", "talent", "settings", "pay", "money"] as const;
/** The first year the company's reports and calendar go back to. */
const FIRST_YEAR = 2000;

/** The values object each form takes in a fill: a fill naming one form with another's values is dropped. */
const FILLS: Record<FormFill["form"], keyof FormFill> = {
    client: "client", meeting: "meeting", new_project: "newProject", edit_project: "editProject", report_bug: "reportBug", invite: "invite", message: "message", log_work: "logWork",
    requirement: "requirement", work_entry_comment: "workEntryComment", report_options: "reportOptions", team: "team", profile: "profile",
    file_rename: "fileRename", file_comment: "fileComment", portal_intro: "portalIntro", portal_message: "portalMessage",
    website_project: "websiteProject", website_service: "websiteService", website_location: "websiteLocation", website_social_link: "websiteSocialLink",
    company_details: "companyDetails", company_expense: "companyExpense", materials: "materials", invoice: "invoice", payment: "payment",
    project_expense: "projectExpense", labour_week: "labourWeek", schedule: "schedule", hour_excuse: "hourExcuse",
};

/**
 * Every page Proton may name, and where it lives here. The company ones are checked against the company routes, the
 * Website ones against the Website area's, the Social media ones and the Lead Search ones against those areas'.
 */
/** `everywhere`: a page every area has, the service areas included, where each has its own copy. */
const PAGES: Record<ProtonPageName, { path: string; company?: true; website?: true; social?: true; leads?: true; talent?: true; everywhere?: true }> = {
    dashboard: { path: "overview" },
    projects: { path: "projects" },
    clients: { path: "clients" },
    people: { path: "people" },
    financials: { path: "financials" },
    meetings: { path: "meetings" },
    activity: { path: "activity" },
    reports: { path: "reports" },
    not_logging: { path: "overview/not-logging" },
    workload: { path: "overview/workload" },
    handed_out: { path: "overview/handed-out" },
    company_overview: { path: "overview", company: true },
    company_expenses: { path: "overhead", company: true },
    settings: { path: "settings", everywhere: true },
    notifications: { path: "notifications", everywhere: true },
    messages: { path: "messages", everywhere: true },
    help: { path: "help", everywhere: true },
    my_advances: { path: "advances", everywhere: true },
    assistant: { path: "assistant", everywhere: true },
    proton_changes: { path: "assistant", everywhere: true },
    // what Proton keeps track of for the person: a view of its own page
    proton_follow_ups: { path: "assistant", everywhere: true },
    // the app's own page, outside every area
    change_password: { path: "change-password" },
    schedules: { path: "schedules", company: true },
    salaries: { path: "salaries", company: true },
    project_pay: { path: "project-pay", company: true },
    proton_budget: { path: "proton", company: true },
    higgsfield_budget: { path: "higgsfield", company: true },
    company_settings: { path: "settings", company: true },
    company_profile: { path: "profile", company: true },
    // the start page, where every signed-in person may go
    launcher: { path: "", company: true },
    time_off: { path: "time-off", company: true },
    company_reports: { path: "reports", company: true },
    company_calendar: { path: "calendar", company: true },
    // the person's own pages, in their domain
    my_work: { path: "my-work" },
    my_profile: { path: "profile" },
    calendar: { path: "calendar" },
    my_time_off: { path: "time-off" },
    // a Design employee's Home (Log hours) and the requirements assigned to them
    log_hours: { path: "log-hours" },
    requirements: { path: "requirements" },
    // the sites a BOQ author writes drafts for
    boq_sites: { path: "boq-sites" },
    // Execution's own: the pocket money and everyone's daily logs, a site staff member's daily log and sites
    pocket: { path: "pocket" },
    site_logs: { path: "site-logs" },
    daily_log: { path: "daily-log" },
    my_sites: { path: "sites" },
    // the Website area: no business of its own
    website_projects: { path: "projects", website: true },
    website_analytics: { path: "analytics", website: true },
    website_services: { path: "services", website: true },
    website_locations: { path: "locations", website: true },
    website_contact: { path: "contact", website: true },
    website_site: { path: "site", website: true },
    website_staff: { path: "staff", website: true },
    website_settings: { path: "settings", website: true },
    // the Social media area: no business of its own either
    social_calendar: { path: "calendar", social: true },
    social_posts: { path: "posts", social: true },
    social_library: { path: "library", social: true },
    social_campaigns: { path: "campaigns", social: true },
    social_accounts: { path: "accounts", social: true },
    social_analytics: { path: "analytics", social: true },
    social_ads: { path: "ads", social: true },
    social_leads: { path: "leads", social: true },
    social_enquiries: { path: "enquiries", social: true },
    social_staff: { path: "staff", social: true },
    social_settings: { path: "settings", social: true },
    // the Lead Search area: no business either; its board opens one opportunity, and its leads page one lead, when Proton gives an id
    opportunities: { path: "opportunities", leads: true },
    lead_search_leads: { path: "leads", leads: true },
    lead_search_searches: { path: "searches", leads: true },
    lead_search_setup: { path: "setup", leads: true },
    talent_jobs: { path: "jobs", talent: true },
    talent_applicants: { path: "applicants", talent: true },
    talent_staff: { path: "staff", talent: true },
    talent_settings: { path: "settings", talent: true },
};

const isId = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;
const isYear = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= FIRST_YEAR && v <= 9999;
const isMonth = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 12;
const monthKey = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}`;

/** The days a page of figures opens on (26 Dec 2026), as every such page reads them in its link (shared/hooks/useLinkedChoice.ts); "" for none. */
const daysQuery = (c: Record<string, unknown>) => (isDay(c.from) && isDay(c.to) && c.from <= c.to ? `from=${c.from}&to=${c.to}` : "");
/** The pages whose figures open on days. */
const DAYS_PAGES: readonly ProtonPageName[] = ["dashboard", "financials", "reports", "company_overview", "social_analytics", "social_ads", "website_analytics"];

/** Design Reports: its tab, the project and the person it narrows to, and the utilization's month. */
function reportsQuery(c: Record<string, unknown>): string {
    return [
        has(REPORT_TABS, c.tab) && `tab=${c.tab}`,
        isId(c.parentId) && `project=${c.parentId}`,
        isId(c.personId) && `person=${c.personId}`,
        c.tab === "utilization" && isYear(c.year) && isMonth(c.month) && `month=${monthKey(c.year, c.month)}`,
    ].filter(Boolean).join("&");
}

/** The query a company page opens on: the reports' kind and period, the salaries' month or year, the calendar's year, month or day. */
function companyQuery(c: Record<string, unknown>): string {
    const month = isYear(c.year) && isMonth(c.month) ? monthKey(c.year, c.month) : null;
    if (c.page === "company_reports") {
        const kind = c.tab === "annual" ? "kind=annual" : null;
        return [kind, isYear(c.year) ? `year=${c.year}` : null, kind ? null : month && `month=${month}`].filter(Boolean).join("&");
    }
    if (c.page === "salaries") {
        // a year for the annual view, else one month
        if (c.tab === "annual") return isYear(c.year) ? `year=${c.year}` : "";
        return month ? `month=${month}` : "";
    }
    if (c.page === "company_calendar") {
        if (isDay(c.day)) return `month=${c.day.slice(0, 7)}&day=${c.day}`;
        return month ? `month=${month}` : isYear(c.year) ? `year=${c.year}` : "";
    }
    return "";
}
const has = <T extends string>(list: readonly T[] | Record<T, unknown>, v: unknown): v is T =>
    typeof v === "string" && (Array.isArray(list) ? list.includes(v as T) : Object.hasOwn(list, v));

/** Each area's page queries, joined: what a page opens on from what Proton named with it. */
const PAGE_QUERIES: Partial<Record<ProtonPageName, PageQueryFn>> = Object.assign({}, ...Object.values(AREA_TARGETS).map((t) => ("pageQueries" in t ? t.pageQueries : {})));

/** Queries joined into one, with its "?"; "" for none. */
function joined(...queries: (string | null | undefined)[]): string {
    const query = queries.map((q) => q?.replace(/^\?/, "")).filter(Boolean).join("&");
    return query ? `?${query}` : "";
}

/** A page's own query and its area's, joined, with the days its figures open on. */
const withQuery = (own: string, page: ProtonPageName, ask: PageAsk, c: Record<string, unknown>): string =>
    joined(own, PAGE_QUERIES[page]?.(ask), DAYS_PAGES.includes(page) ? daysQuery(c) : null);

/** A target as a step: its route, a page's opener or the log work window. */
function stepOfTarget(target: SurfaceTarget | null, label: string): UiStep | null {
    if (!target) return null;
    return target.kind === "go" ? { kind: "go", path: target.path, label }
        : target.kind === "opener" ? { kind: "opener", id: target.id, label }
        : target.options ? { kind: "log_work", label, options: target.options } : { kind: "log_work", label };
}

/**
 * Turns one command from the API into a step, or null. Nothing is taken on trust: an unknown type, a bad id, a domain
 * this person can't see, or a page their own route access refuses all give null. Routes are built here, from this
 * app's own route table; the API never sends an address.
 */
/** The query of a page every area has: help on a topic, one notification, or a view of Proton's own page. */
function everywhereQuery(c: Record<string, unknown>): string {
    if (c.page === "help" && has(HELP_TOPICS, c.helpTopic)) return `?topic=${c.helpTopic}`;
    // what Proton changed, and what it keeps track of, are views of its own page
    if (c.page === "proton_changes") return "?view=changes";
    if (c.page === "proton_follow_ups") return "?view=follow-ups";
    // one notification: the page opens what it is about, as clicking it would
    if (c.page === "notifications" && isId(c.itemId)) return `?open=${c.itemId}`;
    return "";
}

/**
 * The part of a page a command scrolls to (22 Dec 2026), and the step that opens its row's record instead when the
 * page doesn't show that row. Null when it names none.
 */
export function spotOf(command: unknown, p: Permissions, current: Domain | null): { ask: SpotAsk; opens: UiStep | null } | null {
    if (typeof command !== "object" || command === null) return null;
    const c = command as Record<string, unknown>;
    if (typeof c.spot !== "string") return null;
    const row = typeof c.row === "object" && c.row !== null ? c.row as Record<string, unknown> : null;
    const shown = row && typeof row.kind === "string" && isId(row.id) ? { kind: row.kind, id: row.id } : null;
    const opens = shown ? stepOf(row!.opens, p, current) : null;
    const figure = typeof c.figure === "string" ? c.figure : null;
    return { ask: { spot: c.spot, row: shown, figure, label: typeof c.label === "string" ? c.label : "" }, opens: opens?.kind === "go" ? opens : null };
}

export function stepOf(command: unknown, p: Permissions, current: Domain | null): UiStep | null {
    if (typeof command !== "object" || command === null) return null;
    const c = command as Record<string, unknown>;
    const label = typeof c.label === "string" ? c.label : "";
    const domainPath = (domain: Domain, path: string): UiStep | null =>
        canOpen(p, domain, path) ? { kind: "go", path: `/${domain}/${path}`, label } : null;
    const visible = (d: unknown): d is Domain => has(DOMAINS, d) && p.canSeeDomain(d);

    switch (c.type) {
        case "refresh":
            return { kind: "refresh" };
        case "open_project": {
            if (!isId(c.id) || !visible(c.domain)) return null;
            const section = c.section != null && has(SECTIONS, c.section) ? SECTIONS[c.section] : null;
            const site = section === "financials" && c.domain === "execution";
            const parts: readonly string[] = section === "files" ? FILE_PARTS : section === "portal" ? PORTAL_PARTS : site ? SITE_PARTS : [];
            const part = !has(parts, c.part) ? "" : c.part === "labour" ? "&part=expenses&view=labour" : `&part=${c.part}`;
            // a Design project's contributors and timeline open on days too
            const days = section === "contributors" || section === "timeline" ? daysQuery(c) : null;
            return domainPath(c.domain, `projects/${c.id}${section ? joined(`tab=${section}${part}`, days) : ""}`);
        }
        case "open_client":
            return isId(c.id) && visible(c.domain) ? domainPath(c.domain, `clients/${c.id}`) : null;
        case "open_person": {
            // company-wide people have no domain of their own: they open in the area the person is in
            const domain = c.domain == null ? current ?? p.visibleDomains[0] : c.domain;
            return isId(c.id) && visible(domain) ? domainPath(domain, `people/${c.id}`) : null;
        }
        case "open_page": {
            if (!has(PAGES, c.page)) return null;
            const page = PAGES[c.page];
            const ask: PageAsk = {
                p, parentId: isId(c.parentId) ? c.parentId : null, option: typeof c.option === "string" ? c.option : null,
                tab: typeof c.tab === "string" ? c.tab : null, itemId: isId(c.itemId) ? c.itemId : null,
            };
            // a page every area has opens in the service area Proton names, where that area has it
            if (page.everywhere && isServiceArea(c.domain)) {
                const target = inService(p, c.domain, `${page.path}${everywhereQuery(c)}`);
                return target?.kind === "go" ? { kind: "go", path: target.path, label } : null;
            }
            if (c.page === "launcher") return { kind: "go", path: "/company", label };
            if (c.page === "change_password") return { kind: "go", path: "/change-password", label };
            if (page.website) {
                return p.hasWebsiteArea && websiteRoutes.find((r) => r.path === page.path)?.access(p) ? { kind: "go", path: `/website/${page.path}${withQuery("", c.page, ask, c)}`, label } : null;
            }
            if (page.social) {
                // an analytics tab is its own address, behind the page's own access
                const path = c.page === "social_analytics" && has(SOCIAL_ANALYTICS_TABS, c.tab) && c.tab !== "overview" ? `analytics/${c.tab}` : page.path;
                const platform = c.page === "social_analytics" && (c.option === "facebook" || c.option === "instagram") ? `platform=${c.option}` : "";
                return p.hasSocialArea && socialRoutes.find((r) => r.path === page.path)?.access(p) ? { kind: "go", path: `/social/${path}${withQuery(platform, c.page, ask, c)}`, label } : null;
            }
            if (page.leads) {
                const path = (c.page === "lead_search_leads" || c.page === "opportunities") && isId(c.id) ? `${page.path}/${c.id}` : page.path;
                return p.hasLeadsArea && leadsRoutes.find((r) => r.path === page.path)?.access(p) ? { kind: "go", path: `/leads/${path}`, label } : null;
            }
            if (page.talent) {
                // the jobs page opens one job when Proton gives its id, and the applicants page that job's applicants
                const [route, path] = c.page === "talent_jobs" && isId(c.id) ? ["jobs/:id", `jobs/${c.id}`]
                    : c.page === "talent_applicants" && isId(c.id) ? [page.path, `${page.path}?job=${c.id}`]
                    : [page.path, page.path];
                return p.hasTalentArea && talentRoutes.find((r) => r.path === route)?.access(p) ? { kind: "go", path: `/talent/${path}`, label } : null;
            }
            if (page.company) {
                const query = withQuery(companyQuery(c), c.page, ask, c);
                return companyRoutes.find((r) => r.path === page.path)?.access(p) ? { kind: "go", path: `/company/${page.path}${query}`, label } : null;
            }
            if (!visible(c.domain)) return null;
            // admins keep meetings on their Overview's tab, super admins on the company overview's
            if (c.page === "meetings" && p.isAdmin) {
                if (!p.has(P.MEETING_MANAGE)) return null;
                if (!p.isSuperAdmin) return domainPath(c.domain, "overview?tab=meetings");
                return companyRoutes.find((r) => r.path === "overview")?.access(p) ? { kind: "go", path: "/company/overview?tab=meetings", label } : null;
            }
            const query = c.page === "projects" && isId(c.clientId) ? `?client=${c.clientId}`
                : c.page === "financials" && has(TABS, c.tab) ? `?tab=${c.tab}`
                : c.page === "reports" ? reportsQuery(c)
                : c.page === "pocket" && has(POCKET_TABS, c.tab) ? `?tab=${c.tab}`
                // the person's own Calendar opens on the month Proton names
                : c.page === "calendar" && isYear(c.year) && isMonth(c.month) ? `?month=${monthKey(c.year, c.month)}`
                : everywhereQuery(c);
            return domainPath(c.domain, `${page.path}${withQuery(query, c.page, ask, c)}`);
        }
        case "open_surface": {
            if (!has(SURFACES, c.surface)) return null;
            // the service areas are no business: their surfaces check them themselves, and a business's never opens there
            const area = isServiceArea(c.domain) ? c.domain : null;
            const domain = c.domain == null || area ? null : visible(c.domain) ? c.domain : undefined;
            if (domain === undefined) return null;
            return stepOfTarget(SURFACES[c.surface]({
                p, domain: area ? null : domain ?? current, current, id: isId(c.id) ? c.id : null, area,
                section: typeof c.settingsSection === "string" ? c.settingsSection : null,
                tab: typeof c.companyTab === "string" ? c.companyTab : null,
                itemId: isId(c.itemId) ? c.itemId : null,
                day: isDay(c.day) ? c.day : null,
                option: typeof c.option === "string" ? c.option : null,
            }), label);
        }
        case "open_record": {
            // any other record: its kind's own place, in the business or service area it is in
            if (!has(RECORDS, c.kind) || !isId(c.id)) return null;
            const area = isServiceArea(c.domain) ? c.domain : null;
            const domain = c.domain == null || area ? null : visible(c.domain) ? c.domain : undefined;
            if (domain === undefined) return null;
            return stepOfTarget(RECORDS[c.kind]({ p, domain: domain ?? (area ? null : current), current, area, id: c.id, parentId: isId(c.parentId) ? c.parentId : null }), label);
        }
        case "fill_form": {
            const fill = c.fill as FormFill | null | undefined;
            if (!fill || !has(FILLS, fill.form) || fill[FILLS[fill.form]] == null) return null;
            if (fill.form !== "message") {
                const at = { id: isId(c.id) ? c.id : null, domain: c.domain == null ? null : visible(c.domain) ? c.domain : undefined };
                // a business this person can't see: the form isn't theirs to open
                if (at.domain === undefined) return null;
                return { kind: "fill", fill, place: placeOf(fill, { id: at.id, domain: at.domain }, p, current) };
            }
            // a draft opens its chat, then waits in the composer for the person to send
            const team = c.surface === "message_team";
            if (!isId(fill.id) || (!team && c.surface !== "message_person")) return null;
            const domain = c.domain == null ? current : visible(c.domain) ? c.domain : null;
            const target = SURFACES[team ? "message_team" : "message_person"]({ p, domain, id: fill.id, section: null, tab: null });
            return target?.kind === "go" ? { kind: "draft", path: target.path, chat: chatOf(team, fill.id), body: fill.message!.body, label } : null;
        }
        case "show_spot": {
            const spot = spotOf(c, p, current);
            return spot ? { kind: "spot", ask: spot.ask } : null;
        }
        case "set_preference":
            if (c.theme === "light" || c.theme === "dark") return { kind: "theme", theme: c.theme };
            if (typeof c.sounds === "boolean") return { kind: "sounds", on: c.sounds };
            return null;
        default:
            return null;
    }
}

/** The most a reply carries (ProtonUiCommand.Pick): a place, a fill, the theme and the sounds. */
const MAX_COMMANDS = 4;

/**
 * Runs the commands of a reply or a confirmed action: one navigation at most, as the API sends them. Returns what was
 * done, in words, for a line in the chat (or that something couldn't be opened here).
 */
export function useRunProtonCommands() {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const p = usePermissions();
    const area = useArea();
    const current = area.kind === "domain" ? area.domain : null;
    // the part being looked for: a newer answer, or a newer card's place, stops it
    const scrolling = useRef<AbortController | null>(null);

    /** `report`: where a fill that waited for its form, or a part looked for on the page, says later what became of it. */
    return useCallback((commands: unknown, report?: (message: string) => void): string | null => {
        if (!Array.isArray(commands) || commands.length === 0) return null;
        scrolling.current?.abort();

        /**
         * Scrolls to the part once it shows: the chat says when it isn't there, and a row the page doesn't show opens
         * on its record's own page instead.
         */
        const scrollTo = (spot: { ask: SpotAsk; opens: UiStep | null }, afterMove: boolean) => {
            const controller = new AbortController();
            scrolling.current = controller;
            const opens = spot.opens?.kind === "go" ? spot.opens : null;
            void scrollToSpot(spot.ask, opens, {
                moved: afterMove, signal: controller.signal, report, shown: keepInView, go: (path) => { markAssistantOpening(); navigate(path); },
            });
        };
        // the API sends at most one place, a fill, then the display choices (theme, sounds): run them in that order
        const done: string[] = [];
        let moved = false;
        for (const command of commands.slice(0, MAX_COMMANDS)) {
            const step = stepOf(command, p, current);
            if (!step) {
                done.push("That couldn't be opened here.");
                continue;
            }

            switch (step.kind) {
                case "go": {
                    // a window that opens on the way doesn't take the keyboard from the person
                    markAssistantOpening();
                    navigate(step.path);
                    moved = true;
                    done.push(`Opened ${step.label}.`);
                    const spot = spotOf(command, p, current);
                    if (spot) scrollTo(spot, true);
                    break;
                }
                case "spot":
                    // the reply says it in words; the chat adds a line only when the part isn't there
                    scrollTo({ ask: step.ask, opens: spotOf(command, p, current)?.opens ?? null }, moved);
                    break;
                case "opener":
                    markAssistantOpening();
                    moved = true;
                    done.push(runOpener(step.id) ? `Opened ${step.label}.` : "That couldn't be opened here.");
                    break;
                case "log_work":
                    markAssistantOpening();
                    openLogWork(step.options);
                    moved = true;
                    done.push(`Opened ${step.label}.`);
                    break;
                case "fill":
                    // the form opens itself when the answer didn't open it: its own link, as a person would follow it
                    if (!moved && !isFormOpen(step.fill) && step.place) {
                        markAssistantOpening();
                        if (step.place.kind === "go") navigate(step.place.path);
                        else if (step.place.kind === "opener") runOpener(step.place.id);
                        else openLogWork();
                        moved = true;
                    }

                    done.push(fillForm(step.fill, { afterMove: moved, report }));
                    break;
                case "draft":
                    markAssistantOpening();
                    setDraft(step.chat, step.body);
                    navigate(step.path);
                    moved = true;
                    done.push(`Wrote ${step.label}: read it, then press Send.`);
                    break;
                case "theme":
                    setTheme(step.theme);
                    done.push(step.theme === "dark" ? "Switched to dark mode." : "Switched to light mode.");
                    break;
                case "sounds":
                    setMessageSounds(step.on);
                    done.push(step.on ? "Message sounds are on." : "Message sounds are off.");
                    break;
                case "refresh":
                    void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "proton" });
                    done.push("Refreshed this page.");
                    break;
            }
        }

        return [...new Set(done)].join(" ");
    }, [navigate, queryClient, p, current]);
}
