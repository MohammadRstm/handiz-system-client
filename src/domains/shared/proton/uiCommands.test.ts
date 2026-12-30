import { describe, expect, it } from "vitest";
import { permissionsOf } from "@/app/permissions/permissions";
import { P } from "@/app/permissions/codes";
import { personas, withPermissions } from "@/test/personas";
import { SURFACES, type ProtonSurface } from "./surfaces";
import { spotOf, stepOf } from "./uiCommands";
import { pageContextOf } from "./useProtonPageContext";

const designAdmin = permissionsOf(personas.designAdmin);
const superAdmin = permissionsOf(personas.superAdmin);
const command = (fields: Record<string, unknown>) => ({ label: "It", id: null, domain: null, section: null, page: null, clientId: null, tab: null, ...fields });

describe("Proton's UI commands", () => {
    it("turn into this app's own routes", () => {
        expect(stepOf(command({ type: "open_project", id: 42, domain: "design", section: "requirements" }), designAdmin, "design"))
            .toEqual({ kind: "go", path: "/design/projects/42?tab=requirements", label: "It" });
        // the project page's newer tabs
        for (const section of ["financials", "payments", "vos", "insights", "analytics", "contributors"]) {
            expect(stepOf(command({ type: "open_project", id: 42, domain: "design", section }), designAdmin, "design"))
                .toEqual({ kind: "go", path: `/design/projects/42?tab=${section}`, label: "It" });
        }
        expect(stepOf(command({ type: "open_client", id: 3, domain: "design" }), designAdmin, "design"))
            .toEqual({ kind: "go", path: "/design/clients/3", label: "It" });
        // a company-wide person opens in the area the person is in
        expect(stepOf(command({ type: "open_person", id: 9, domain: null }), designAdmin, "design"))
            .toEqual({ kind: "go", path: "/design/people/9", label: "It" });
        expect(stepOf(command({ type: "open_page", page: "projects", domain: "design", clientId: 3 }), designAdmin, "design"))
            .toEqual({ kind: "go", path: "/design/projects?client=3", label: "It" });
        expect(stepOf(command({ type: "open_page", page: "company_overview" }), superAdmin, null))
            .toEqual({ kind: "go", path: "/company/overview", label: "It" });
        // the Financials page's tabs, its Insights tab included
        for (const tab of ["billing", "costs", "insights"]) {
            expect(stepOf(command({ type: "open_page", page: "financials", domain: "execution", tab }), superAdmin, "execution"))
                .toEqual({ kind: "go", path: `/execution/financials?tab=${tab}`, label: "It" });
        }
        expect(stepOf(command({ type: "open_page", page: "financials", domain: "design", tab: "risks" }), superAdmin, "design"))
            .toEqual({ kind: "go", path: "/design/financials", label: "It" });
        // the Reports page's Utilization tab; a Financials tab means nothing there
        expect(stepOf(command({ type: "open_page", page: "reports", domain: "design", tab: "utilization" }), superAdmin, "design"))
            .toEqual({ kind: "go", path: "/design/reports?tab=utilization", label: "It" });
        expect(stepOf(command({ type: "open_page", page: "reports", domain: "design", tab: "insights" }), superAdmin, "design"))
            .toEqual({ kind: "go", path: "/design/reports", label: "It" });
        expect(stepOf(command({ type: "open_page", page: "financials", domain: "design", tab: "utilization" }), superAdmin, "design"))
            .toEqual({ kind: "go", path: "/design/financials", label: "It" });
        expect(stepOf(command({ type: "refresh" }), designAdmin, "design")).toEqual({ kind: "refresh" });
    });

    it("open the pages added for a super admin, each by its own route's access", () => {
        const go = (fields: Record<string, unknown>, who = superAdmin, current: "design" | null = null) => stepOf(command({ type: "open_page", ...fields }), who, current);
        expect(go({ page: "not_logging", domain: "design" }, superAdmin, "design")).toMatchObject({ path: "/design/overview/not-logging" });
        expect(go({ page: "handed_out", domain: "design" }, superAdmin, "design")).toMatchObject({ path: "/design/overview/handed-out" });
        expect(go({ page: "proton_changes", domain: "design" }, superAdmin, "design")).toMatchObject({ path: "/design/assistant?view=changes" });
        expect(go({ page: "reports", domain: "design", tab: "money" }, superAdmin, "design")).toMatchObject({ path: "/design/reports?tab=money" });
        expect(go({ page: "time_off" })).toMatchObject({ path: "/company/time-off" });
        expect(go({ page: "my_advances", domain: "design" })).toMatchObject({ path: "/design/advances" });
        expect(go({ page: "assistant", domain: "design" })).toMatchObject({ path: "/design/assistant" });
        expect(go({ page: "change_password" })).toMatchObject({ path: "/change-password" });
        expect(go({ page: "website_settings" })).toMatchObject({ path: "/website/settings" });
        expect(go({ page: "talent_staff" })).toMatchObject({ path: "/talent/staff" });
        expect(go({ page: "talent_settings" })).toMatchObject({ path: "/talent/settings" });
        expect(go({ page: "talent_jobs", id: 7 })).toMatchObject({ path: "/talent/jobs/7" });
        expect(go({ page: "talent_applicants", id: 7 })).toMatchObject({ path: "/talent/applicants?job=7" });
        expect(go({ page: "talent_applicants" })).toMatchObject({ path: "/talent/applicants" });
        // the company's reports and calendar, on the period asked for
        expect(go({ page: "company_reports", tab: "annual", year: 2025 })).toMatchObject({ path: "/company/reports?kind=annual&year=2025" });
        expect(go({ page: "company_reports", year: 2026, month: 3 })).toMatchObject({ path: "/company/reports?year=2026&month=2026-03" });
        expect(go({ page: "company_calendar", year: 2026, month: 11 })).toMatchObject({ path: "/company/calendar?month=2026-11" });
        expect(go({ page: "company_calendar", day: "2026-11-04" })).toMatchObject({ path: "/company/calendar?month=2026-11&day=2026-11-04" });
        expect(go({ page: "company_calendar", year: 2025 })).toMatchObject({ path: "/company/calendar?year=2025" });
        // a period that isn't one is left out, never passed through
        expect(go({ page: "company_calendar", day: "2026-11-04&x=1", year: "2026" })).toMatchObject({ path: "/company/calendar" });
        // the company's own pages stay closed to a Design admin
        expect(go({ page: "company_reports" }, designAdmin, "design")).toBeNull();
        expect(go({ page: "time_off" }, designAdmin, "design")).toBeNull();
    });

    it("open the tabs, topics and sections a page has, and none it doesn't", () => {
        const go = (fields: Record<string, unknown>, who = superAdmin, current: "design" | "execution" | null = null) => stepOf(command(fields), who, current);
        expect(go({ type: "open_page", page: "social_analytics", tab: "audience" })).toMatchObject({ path: "/social/analytics/audience" });
        expect(go({ type: "open_page", page: "social_analytics", tab: "overview" })).toMatchObject({ path: "/social/analytics" });
        expect(go({ type: "open_page", page: "pocket", domain: "execution", tab: "transactions" }, superAdmin, "execution")).toMatchObject({ path: "/execution/pocket?tab=transactions" });
        expect(go({ type: "open_page", page: "help", domain: "design", helpTopic: "money" }, superAdmin, "design")).toMatchObject({ path: "/design/help?topic=money" });
        expect(go({ type: "open_page", page: "help", domain: "design", helpTopic: "../x" }, superAdmin, "design")).toMatchObject({ path: "/design/help" });
        expect(go({ type: "open_project", id: 4, domain: "design", section: "boa" }, superAdmin, "design")).toMatchObject({ path: "/design/projects/4?tab=boa" });
        expect(go({ type: "open_surface", surface: "company_overview_tab", companyTab: "meetings" })).toMatchObject({ path: "/company/overview?tab=meetings" });
        expect(go({ type: "open_surface", surface: "company_overview_tab", companyTab: "forecast" })).toMatchObject({ path: "/company/overview?tab=forecast" });
        expect(go({ type: "open_surface", surface: "company_overview_tab", companyTab: "pipeline" })).toMatchObject({ path: "/company/overview?tab=pipeline" });
        // settings: in a business its own; outside one the company's, on the business asked for; media in the Social media area
        expect(go({ type: "open_surface", surface: "settings_section", domain: "design", settingsSection: "types" }, superAdmin, "design"))
            .toMatchObject({ path: "/design/settings?section=types" });
        expect(go({ type: "open_surface", surface: "settings_section", domain: "execution", settingsSection: "finance" }))
            .toMatchObject({ path: "/company/settings?section=finance&domain=execution" });
        expect(go({ type: "open_surface", surface: "settings_section", domain: "social", settingsSection: "media" }))
            .toMatchObject({ path: "/social/settings?section=media" });
        expect(go({ type: "open_surface", surface: "settings_section", domain: "design", settingsSection: "x" }, superAdmin, "design")).toBeNull();
        expect(go({ type: "open_surface", surface: "settings_section", domain: "social", settingsSection: "media" }, designAdmin, "design")).toBeNull();
    });

    it("open one notification through the notifications page's own link", () => {
        expect(stepOf(command({ type: "open_page", page: "notifications", domain: "design", itemId: 275 }), superAdmin, "design"))
            .toMatchObject({ kind: "go", path: "/design/notifications?open=275" });
        expect(stepOf(command({ type: "open_page", page: "notifications", domain: "design", itemId: "275" }), superAdmin, "design"))
            .toMatchObject({ kind: "go", path: "/design/notifications" });
    });

    it("open a project's windows on their own links, and the new post form in the Social media area", () => {
        const go = (fields: Record<string, unknown>, who = superAdmin) => stepOf(command({ type: "open_surface", domain: "design", id: 4, ...fields }), who, "design");
        expect(go({ surface: "view_invoice", itemId: 12 })).toMatchObject({ path: "/design/projects/4?invoice=12" });
        expect(go({ surface: "send_invoice", itemId: 12 })).toMatchObject({ path: "/design/projects/4?send=12" });
        expect(go({ surface: "record_payment", itemId: 12 })).toMatchObject({ path: "/design/projects/4?pay=12" });
        expect(go({ surface: "record_payment" })).toMatchObject({ path: "/design/projects/4?pay=1" });
        expect(go({ surface: "view_receipt", itemId: 31 })).toMatchObject({ path: "/design/projects/4?receipt=31" });
        expect(go({ surface: "auto_invoice" })).toMatchObject({ path: "/design/projects/4?invoice=auto" });
        expect(go({ surface: "blocked_change", itemId: 8 })).toMatchObject({ path: "/design/projects/4?blocked=8" });
        expect(go({ surface: "project_progress" })).toMatchObject({ path: "/design/projects/4?progress=1" });
        expect(go({ surface: "project_about" })).toMatchObject({ path: "/design/projects/4?about=1" });
        expect(go({ surface: "payment_history" })).toMatchObject({ path: "/design/projects/4?money=history" });
        expect(go({ surface: "project_client" })).toMatchObject({ path: "/design/projects/4?money=client" });
        expect(go({ surface: "message_group", id: null, itemId: 5 })).toMatchObject({ path: "/design/messages?custom=5" });
        expect(go({ surface: "announcements", id: null })).toMatchObject({ path: "/design/messages?announcements=1" });
        expect(go({ surface: "new_social_post", domain: "social", id: null, day: "2026-12-20", itemId: 3 }))
            .toMatchObject({ path: "/social/posts/new?day=2026-12-20&campaign=3" });
        expect(go({ surface: "project_budget" })).toMatchObject({ path: "/design/projects/4?tab=financials&budget=set" });
        expect(go({ surface: "budget_history", domain: "execution" })).toMatchObject({ path: "/execution/projects/4?tab=financials&part=overview&budget=history" });
        expect(go({ surface: "new_design_vo" })).toMatchObject({ path: "/design/projects/4?tab=vos&vo=new" });
        expect(go({ surface: "send_design_vo", itemId: 6 })).toMatchObject({ path: "/design/projects/4?tab=vos&vo=6" });
        expect(go({ surface: "supervision_taken", domain: "execution" })).toMatchObject({ path: "/execution/projects/4?tab=financials&part=supervision&supervision=record" });
        expect(go({ surface: "supervision_taken" })).toBeNull();
        expect(go({ surface: "my_access", id: null })).toMatchObject({ path: "/company/profile?access=1" });
        // a window that needs its record opens nothing without it; a Design admin has no social media
        expect(go({ surface: "view_invoice" })).toBeNull();
        expect(go({ surface: "new_social_post", domain: "social", id: null }, designAdmin)).toBeNull();
    });

    it("reject what they don't know, can't parse, or the person may not open", () => {
        const refused = [
            command({ type: "navigate_to_url", url: "javascript:alert(1)" }),
            command({ type: "open_project", id: "42", domain: "design" }),
            command({ type: "open_project", id: -1, domain: "design" }),
            command({ type: "open_project", id: 1.5, domain: "design" }),
            command({ type: "open_project", id: 42, domain: "../admin" }),
            command({ type: "open_project", id: 42, domain: "execution" }), // a domain this admin can't see
            command({ type: "open_page", page: "admin_panel", domain: "design" }),
            command({ type: "open_page", page: "company_overview" }), // the company area isn't a Design admin's
            null,
            "open_project",
        ];
        for (const c of refused) expect(stepOf(c, designAdmin, "design")).toBeNull();
        // an unknown tab or section is dropped, not passed through
        expect(stepOf(command({ type: "open_project", id: 42, domain: "design", section: "x\"><script>" }), designAdmin, "design"))
            .toEqual({ kind: "go", path: "/design/projects/42", label: "It" });
    });
});

/** A page that reports neither a tab nor a period. */
const NOTHING_SHOWN = { tab: null, companyTab: null, from: null, to: null };

describe("the page context", () => {
    it("says the tab and the days the page reports it shows", () => {
        expect(pageContextOf("/design/financials", "?tab=costs", null, { tab: "costs", from: "2026-11-01", to: "2026-11-30" }))
            .toMatchObject({ page: "financials", tab: "costs", companyTab: null, from: "2026-11-01", to: "2026-11-30" });
        expect(pageContextOf("/company/overview", "", null, { companyTab: "overview", from: "2026-10-01", to: "2026-12-26" }))
            .toMatchObject({ page: "company_overview", tab: null, companyTab: "overview", from: "2026-10-01" });
    });

    it("names the area, page, record and tab only", () => {
        expect(pageContextOf("/design/projects/42", "?tab=requirements&report=1"))
            .toEqual({ area: "design", page: "projects", entityType: "project", entityId: 42, section: "requirements", part: null, surface: null, ...NOTHING_SHOWN });
        expect(pageContextOf("/design/projects/42", "?tab=contributors")?.section).toBe("contributors");
        expect(pageContextOf("/design/projects/42", "?tab=analytics")?.section).toBe("analytics");
        expect(pageContextOf("/execution/clients/7", "")).toEqual({ area: "execution", page: "clients", entityType: "client", entityId: 7, section: null, part: null, surface: null, ...NOTHING_SHOWN });
        expect(pageContextOf("/design/people/5", "?tab=requirements")).toEqual({ area: "design", page: "people", entityType: "person", entityId: 5, section: null, part: null, surface: null, ...NOTHING_SHOWN });
        expect(pageContextOf("/company/overhead", "")).toEqual({ area: "company", page: "company_expenses", entityType: null, entityId: null, section: null, part: null, surface: null, ...NOTHING_SHOWN });
        expect(pageContextOf("/design/settings", "?section=admins")).toEqual({ area: "design", page: "settings", entityType: null, entityId: null, section: null, part: null, surface: null, ...NOTHING_SHOWN });
        expect(pageContextOf("/design/projects/new-thing", "")).toEqual({ area: "design", page: "projects", entityType: null, entityId: null, section: null, part: null, surface: null, ...NOTHING_SHOWN });
        expect(pageContextOf("/company", "")).toEqual({ area: "company", page: "launcher", entityType: null, entityId: null, section: null, part: null, surface: null, ...NOTHING_SHOWN });
        expect(pageContextOf("/no-access", "")).toBeNull();
    });

    it("names a files or portal tab's part, and the Website area's pages and open project", () => {
        expect(pageContextOf("/design/projects/42", "?tab=portal&part=discussion&item=3")).toMatchObject({ section: "portal", part: "discussion" });
        expect(pageContextOf("/design/projects/42", "?tab=files&part=drawing")).toMatchObject({ section: "files", part: "drawing" });
        // a Design client project's client payments and variation orders
        expect(pageContextOf("/design/projects/42", "?tab=vos")).toMatchObject({ entityType: "project", section: "vos", part: null });
        expect(pageContextOf("/design/projects/42", "?tab=payments")).toMatchObject({ section: "payments" });
        // a Design client project's or a site's insights
        expect(pageContextOf("/execution/projects/7", "?tab=insights")).toMatchObject({ entityType: "project", section: "insights", part: null });
        // a part another tab doesn't have, or no tab at all, names none
        expect(pageContextOf("/design/projects/42", "?tab=files&part=discussion")?.part).toBeNull();
        expect(pageContextOf("/design/projects/42", "?part=access")?.part).toBeNull();
        expect(pageContextOf("/website/projects", "?project=8")).toEqual({
            area: "website", page: "website_projects", entityType: "website_project", entityId: 8, section: null, part: null, surface: null, ...NOTHING_SHOWN,
        });
        expect(pageContextOf("/website/analytics", "?project=8")).toMatchObject({ page: "website_analytics", entityType: null, entityId: null });
        expect(pageContextOf("/website/projects/8", "")).toMatchObject({ entityType: null, entityId: null });
    });

    it("tells Proton the Social media area and which of its pages the person is on", () => {
        expect(pageContextOf("/social/accounts", "")).toEqual({ area: "social", page: "social_accounts", entityType: null, entityId: null, section: null, part: null, surface: null, ...NOTHING_SHOWN });
        expect(pageContextOf("/social/calendar", "")).toMatchObject({ area: "social", page: "social_calendar" });
        expect(pageContextOf("/social/library", "?item=4")).toMatchObject({ area: "social", page: "social_library", entityType: null, entityId: null });
        expect(pageContextOf("/social/campaigns", "")).toMatchObject({ area: "social", page: "social_campaigns" });
        expect(pageContextOf("/social/analytics", "")).toMatchObject({ area: "social", page: "social_analytics", entityType: null, entityId: null });
        expect(pageContextOf("/social/ads", "")).toMatchObject({ area: "social", page: "social_ads" });
        expect(pageContextOf("/social/leads", "")).toMatchObject({ area: "social", page: "social_leads" });
        // a post or a campaign is a record of its page, named to Proton only for someone who may see it (22 Dec 2026)
        expect(pageContextOf("/social/posts/5", "")).toMatchObject({ area: "social", page: "social_posts", entityType: "social_post", entityId: 5 });
        expect(pageContextOf("/social/campaigns/3", "")).toMatchObject({ page: "social_campaigns", entityType: "social_campaign", entityId: 3 });
        // the pages with nothing for Proton to know
        expect(pageContextOf("/social/settings", "?section=media")).toMatchObject({ area: "social", page: null });
    });

    it("tells Proton the Lead Search area, which of its pages the person is on, and the lead open there", () => {
        expect(pageContextOf("/leads/leads", "")).toEqual({ area: "leads", page: "lead_search_leads", entityType: null, entityId: null, section: null, part: null, surface: null, ...NOTHING_SHOWN });
        // one lead, by its id: the API names it only to someone who sees Lead Search, and never passes on its quotes
        expect(pageContextOf("/leads/leads/12", "")).toMatchObject({ area: "leads", page: "lead_search_leads", entityType: "lead_search_lead", entityId: 12 });
        expect(pageContextOf("/leads/searches", "")).toMatchObject({ area: "leads", page: "lead_search_searches" });
        expect(pageContextOf("/leads/setup", "")).toMatchObject({ area: "leads", page: "lead_search_setup" });
        expect(pageContextOf("/leads/profile", "")).toMatchObject({ area: "leads", page: "company_profile" });
        // the opportunity board, and one opportunity on it
        expect(pageContextOf("/leads/opportunities", "")).toMatchObject({ area: "leads", page: "opportunities", entityType: null, entityId: null });
        expect(pageContextOf("/leads/opportunities/7", "")).toMatchObject({ area: "leads", page: "opportunities", entityType: "opportunity", entityId: 7 });
    });

    it("names an Execution site's part, ground labour included, and Execution's own pages", () => {
        // a site's page is its Financials tab unless another tab is open
        expect(pageContextOf("/execution/projects/7", "?part=boqs")).toMatchObject({ entityType: "project", entityId: 7, section: "financials", part: "boqs" });
        expect(pageContextOf("/execution/projects/7", "?part=expenses&view=labour")?.part).toBe("labour");
        expect(pageContextOf("/execution/projects/7", "?tab=meetings&part=boqs")).toMatchObject({ section: "meetings", part: null });
        expect(pageContextOf("/execution/daily-log", "")?.page).toBe("daily_log");
        expect(pageContextOf("/execution/sites", "")?.page).toBe("my_sites");
        expect(pageContextOf("/execution/site-logs", "")?.page).toBe("site_logs");
        expect(pageContextOf("/execution/pocket", "")?.page).toBe("pocket");
    });
});

describe("Proton opening forms and windows", () => {
    const surface = (name: string, fields: Record<string, unknown> = {}) => command({ type: "open_surface", surface: name, ...fields });

    it("opens each through its own link, on the page it belongs to", () => {
        expect(stepOf(surface("edit_project", { id: 42, domain: "design" }), designAdmin, "design"))
            .toEqual({ kind: "go", path: "/design/projects/42?details=1", label: "It" });
        expect(stepOf(surface("new_project", { domain: "design" }), designAdmin, "design")).toMatchObject({ path: "/design/projects?new=1" });
        expect(stepOf(surface("message_person", { id: 9, domain: "design" }), designAdmin, "design")).toMatchObject({ path: "/design/messages?with=9" });
        expect(stepOf(surface("settings_section", { domain: "design", settingsSection: "finance" }), superAdmin, "design"))
            .toMatchObject({ path: "/design/settings?section=finance" });
        expect(stepOf(surface("company_overview_tab", { companyTab: "teams" }), superAdmin, null)).toMatchObject({ path: "/company/overview?tab=teams" });
        expect(stepOf(surface("holidays"), superAdmin, null)).toMatchObject({ path: "/company/calendar" });
        expect(stepOf(surface("report_bug"), designAdmin, "design")).toEqual({ kind: "opener", id: "report_bug", label: "It" });
        expect(stepOf(surface("log_work", { domain: "design" }), permissionsOf(personas.designEmployee), "design")).toEqual({ kind: "log_work", label: "It" });
    });

    it("opens nothing the person couldn't open themselves", () => {
        // the Design admin sees no money and no Execution
        expect(stepOf(surface("new_invoice", { id: 42, domain: "design" }), designAdmin, "design")).toBeNull();
        expect(stepOf(surface("project_report", { id: 42, domain: "design" }), designAdmin, "design")).toBeNull();
        expect(stepOf(surface("site_pricing", { id: 7, domain: "execution" }), designAdmin, "design")).toBeNull();
        expect(stepOf(surface("add_company_expense"), designAdmin, "design")).toBeNull();
        // the holidays are set on the company calendar, which the Design admin doesn't see
        expect(stepOf(surface("holidays"), designAdmin, "design")).toBeNull();
        // a made-up section, a missing id, an unknown surface
        expect(stepOf(surface("settings_section", { domain: "design", settingsSection: "x\"><script>" }), superAdmin, "design")).toBeNull();
        expect(stepOf(surface("edit_project", { domain: "design" }), designAdmin, "design")).toBeNull();
        expect(stepOf(surface("complete_project", { id: 42, domain: "design" }), superAdmin, "design")).toBeNull();
    });

    it("can't reach a one-click confirm, whoever asks", () => {
        for (const name of Object.keys(SURFACES) as ProtonSurface[]) {
            for (const domain of ["design", "execution"] as const) {
                const target = SURFACES[name]({ p: superAdmin, domain, id: 1, section: "general", tab: "overview" });
                if (target?.kind === "go") expect(target.path).not.toMatch(/complete=|void|delete|discard|deactivate|top-?up/i);
            }
        }
    });

    it("changes the theme or the sounds, and nothing else", () => {
        expect(stepOf(command({ type: "set_preference", theme: "dark" }), designAdmin, "design")).toEqual({ kind: "theme", theme: "dark" });
        expect(stepOf(command({ type: "set_preference", sounds: false }), designAdmin, "design")).toEqual({ kind: "sounds", on: false });
        expect(stepOf(command({ type: "set_preference", theme: "javascript:" }), designAdmin, "design")).toBeNull();
    });

    it("opens an employee's own pages for them, and not for an admin, who has none", () => {
        const designer = permissionsOf(personas.designEmployee);
        expect(stepOf(command({ type: "open_page", page: "my_work", domain: "design" }), designer, "design")).toMatchObject({ path: "/design/my-work" });
        expect(stepOf(command({ type: "open_page", page: "my_profile", domain: "design" }), designer, "design")).toMatchObject({ path: "/design/profile" });
        // there is no pay page: employees don't see their pay
        expect(stepOf(command({ type: "open_page", page: "my_pay", domain: "design" }), designer, "design")).toBeNull();
    });

    it("opens the person's own Calendar, on the month asked for, for employees, admins and super admins", () => {
        const designer = permissionsOf(personas.designEmployee);
        const calendar = (p: typeof designer, domain: string, fields: Record<string, unknown> = {}) =>
            stepOf(command({ type: "open_page", page: "calendar", domain, ...fields }), p, domain as "design" | "execution");
        expect(calendar(designer, "design")).toMatchObject({ path: "/design/calendar" });
        expect(calendar(designAdmin, "design", { year: 2027, month: 2 })).toMatchObject({ path: "/design/calendar?month=2027-02" });
        expect(calendar(superAdmin, "execution", { year: 2026, month: 12 })).toMatchObject({ path: "/execution/calendar?month=2026-12" });
        // a month needs its year, and nothing else is taken
        expect(calendar(designer, "design", { month: 2 })).toMatchObject({ path: "/design/calendar" });
        expect(calendar(designer, "design", { year: "2027&x=1", month: 2 })).toMatchObject({ path: "/design/calendar" });
        // an admin has no Calendar in a business they don't see
        expect(calendar(designAdmin, "execution")).toBeNull();
    });

    it("opens the Website area for those who may enter it", () => {
        const webEditor = permissionsOf(personas.websiteAdmin);
        expect(stepOf(command({ type: "open_page", page: "website_projects" }), superAdmin, "design")).toMatchObject({ path: "/website/projects" });
        expect(stepOf(command({ type: "open_page", page: "website_analytics" }), webEditor, null)).toMatchObject({ path: "/website/analytics" });
        expect(stepOf(surface("new_website_project", { domain: "website" }), webEditor, null)).toMatchObject({ path: "/website/projects?new=1" });
        // a website project opens in its form
        expect(stepOf(surface("edit_website_project", { id: 8, domain: "website" }), superAdmin, "design")).toMatchObject({ path: "/website/projects?project=8" });
        expect(stepOf(surface("invite_website_staff", { domain: "website" }), superAdmin, "design")).toMatchObject({ path: "/website/staff?invite=1" });

        // a Design admin has no Website area; website staff see no people, so no staff page
        expect(stepOf(command({ type: "open_page", page: "website_projects" }), designAdmin, "design")).toBeNull();
        expect(stepOf(surface("edit_website_project", { id: 8, domain: "website" }), designAdmin, "design")).toBeNull();
        expect(stepOf(command({ type: "open_page", page: "website_staff" }), webEditor, null)).toBeNull();
        expect(stepOf(surface("invite_website_staff", { domain: "website" }), webEditor, null)).toBeNull();
        // a business's form never opens in the Website area
        expect(stepOf(surface("new_project", { domain: "website" }), superAdmin, "design")).toBeNull();
    });

    it("opens the Social media area's six pages for those who may enter it", () => {
        const maya = permissionsOf(personas.socialAdmin);
        const pages = { social_calendar: "calendar", social_posts: "posts", social_library: "library", social_campaigns: "campaigns", social_accounts: "accounts", social_analytics: "analytics" };
        for (const [page, path] of Object.entries(pages)) {
            expect(stepOf(command({ type: "open_page", page }), maya, null), page).toEqual({ kind: "go", path: `/social/${path}`, label: "It" });
            expect(stepOf(command({ type: "open_page", page }), superAdmin, "design"), page).toMatchObject({ path: `/social/${path}` });
            // a Design admin has no Social media area
            expect(stepOf(command({ type: "open_page", page }), designAdmin, "design"), page).toBeNull();
        }
        // the analytics page needs its own permission: someone who may only see the area is not taken there
        const viewer = permissionsOf(withPermissions(personas.designAdmin, { grant: [P.SOCIAL_VIEW] }));
        expect(stepOf(command({ type: "open_page", page: "social_analytics" }), viewer, "design")).toBeNull();
        expect(stepOf(command({ type: "open_page", page: "social_posts" }), viewer, "design")).toMatchObject({ path: "/social/posts" });
    });

    it("opens social media's Ads and Leads only for whoever holds their permissions", () => {
        expect(stepOf(command({ type: "open_page", page: "social_ads" }), superAdmin, "design")).toMatchObject({ path: "/social/ads" });
        expect(stepOf(command({ type: "open_page", page: "social_leads" }), superAdmin, "design")).toMatchObject({ path: "/social/leads" });
        // social media's own staff don't hold them by default
        const maya = permissionsOf(personas.socialAdmin);
        expect(stepOf(command({ type: "open_page", page: "social_ads" }), maya, null)).toBeNull();
        expect(stepOf(command({ type: "open_page", page: "social_leads" }), maya, null)).toBeNull();
    });

    it("opens Lead Search's pages, and one lead or opportunity by its id, only for whoever may enter it", () => {
        const pages = { opportunities: "opportunities", lead_search_leads: "leads", lead_search_searches: "searches", lead_search_setup: "setup" };
        for (const [page, path] of Object.entries(pages)) {
            expect(stepOf(command({ type: "open_page", page }), superAdmin, "design"), page).toEqual({ kind: "go", path: `/leads/${path}`, label: "It" });
            // nobody else holds its permissions by default
            expect(stepOf(command({ type: "open_page", page }), designAdmin, "design"), page).toBeNull();
            expect(stepOf(command({ type: "open_page", page }), permissionsOf(personas.socialAdmin), null), page).toBeNull();
        }
        expect(stepOf(command({ type: "open_page", page: "lead_search_leads", id: 12 }), superAdmin, null)).toMatchObject({ path: "/leads/leads/12" });
        expect(stepOf(command({ type: "open_page", page: "opportunities", id: 7 }), superAdmin, null)).toMatchObject({ path: "/leads/opportunities/7" });
        // an id means nothing on the others
        expect(stepOf(command({ type: "open_page", page: "lead_search_searches", id: 12 }), superAdmin, null)).toMatchObject({ path: "/leads/searches" });
        // someone given it by hand is taken there; run alone reads nothing
        const viewer = permissionsOf(withPermissions(personas.designAdmin, { grant: [P.LEAD_SEARCH_VIEW] }));
        expect(stepOf(command({ type: "open_page", page: "lead_search_setup" }), viewer, "design")).toMatchObject({ path: "/leads/setup" });
        expect(stepOf(command({ type: "open_page", page: "opportunities" }), viewer, "design")).toBeNull();
        const runner = permissionsOf(withPermissions(personas.designAdmin, { grant: [P.LEAD_SEARCH_RUN] }));
        expect(stepOf(command({ type: "open_page", page: "lead_search_leads" }), runner, "design")).toBeNull();
    });

    it("opens a Design project's files and client portal on their parts", () => {
        expect(stepOf(command({ type: "open_project", id: 42, domain: "design", section: "files", part: "drawing" }), designAdmin, "design"))
            .toMatchObject({ path: "/design/projects/42?tab=files&part=drawing" });
        expect(stepOf(command({ type: "open_project", id: 42, domain: "design", section: "portal", part: "discussion" }), designAdmin, "design"))
            .toMatchObject({ path: "/design/projects/42?tab=portal&part=discussion" });
        // a part the tab doesn't have is dropped
        expect(stepOf(command({ type: "open_project", id: 42, domain: "design", section: "files", part: "access" }), designAdmin, "design"))
            .toMatchObject({ path: "/design/projects/42?tab=files" });

        expect(stepOf(surface("file_comments", { id: 42, domain: "design", itemId: 5 }), designAdmin, "design"))
            .toMatchObject({ path: "/design/projects/42?tab=files&comments=5" });
        expect(stepOf(surface("view_project_file", { id: 42, domain: "design", itemId: 5 }), designAdmin, "design"))
            .toMatchObject({ path: "/design/projects/42?tab=files&view=5" });
        expect(stepOf(surface("view_project_file", { id: 42, domain: "design" }), designAdmin, "design")).toBeNull();
        expect(stepOf(surface("portal_discussion", { id: 42, domain: "design", itemId: 5 }), designAdmin, "design"))
            .toMatchObject({ path: "/design/projects/42?tab=portal&part=discussion&item=5" });
        expect(stepOf(surface("portal_preview", { id: 42, domain: "design" }), superAdmin, "design")).toMatchObject({ path: "/design/projects/42/portal-preview" });

        // a file's comments need the file; the preview, the portal's files; neither is on a site
        expect(stepOf(surface("file_comments", { id: 42, domain: "design" }), designAdmin, "design")).toBeNull();
        expect(stepOf(surface("portal_preview", { id: 42, domain: "design" }), permissionsOf(personas.designEmployee), "design")).toBeNull();
        expect(stepOf(surface("portal_discussion", { id: 7, domain: "execution" }), superAdmin, "execution")).toBeNull();
    });

    it("opens an Execution site's parts, a BOQ, the pocket money windows and Execution's own pages, for those who may", () => {
        const siteStaff = permissionsOf(personas.executionEmployee);
        const site = (part: string) => command({ type: "open_project", id: 7, domain: "execution", section: "financials", part });
        expect(stepOf(site("boqs"), superAdmin, "execution")).toMatchObject({ path: "/execution/projects/7?tab=financials&part=boqs" });
        // ground labour is a view of the expenses part
        expect(stepOf(site("labour"), siteStaff, "execution")).toMatchObject({ path: "/execution/projects/7?tab=financials&part=expenses&view=labour" });
        // a site's part isn't a Design project's
        expect(stepOf(command({ type: "open_project", id: 42, domain: "design", section: "financials", part: "boqs" }), superAdmin, "design"))
            .toMatchObject({ path: "/design/projects/42?tab=financials" });

        expect(stepOf(surface("view_boq", { id: 7, domain: "execution", itemId: 3 }), superAdmin, "execution"))
            .toMatchObject({ path: "/execution/projects/7?tab=financials&part=boqs&boq=3" });
        expect(stepOf(surface("view_boq", { id: 7, domain: "execution" }), superAdmin, "execution")).toBeNull();
        expect(stepOf(surface("to_pocket", { id: 7, domain: "execution" }), superAdmin, "execution")).toMatchObject({ path: "/execution/projects/7?money=to-pocket" });
        // a Design project's departments window, for whoever may edit the project; a site has none
        expect(stepOf(surface("project_departments", { id: 42, domain: "design" }), superAdmin, "design")).toMatchObject({ path: "/design/projects/42?departments=edit" });
        expect(stepOf(surface("project_departments", { id: 7, domain: "execution" }), superAdmin, "execution")).toBeNull();
        expect(stepOf(surface("ask_pocket", { id: 7, domain: "execution" }), superAdmin, "execution")).toMatchObject({ path: "/execution/projects/7?money=ask-pocket" });
        expect(stepOf(surface("ask_pocket", { id: 7, domain: "execution" }), siteStaff, "execution")).toBeNull();
        expect(stepOf(surface("settings_section", { domain: "execution", settingsSection: "labels" }), superAdmin, "execution"))
            .toMatchObject({ path: "/execution/settings?section=labels" });

        expect(stepOf(command({ type: "open_page", page: "pocket", domain: "execution" }), superAdmin, "execution")).toMatchObject({ path: "/execution/pocket" });
        expect(stepOf(command({ type: "open_page", page: "site_logs", domain: "execution" }), superAdmin, "execution")).toMatchObject({ path: "/execution/site-logs" });
        expect(stepOf(command({ type: "open_page", page: "daily_log", domain: "execution" }), siteStaff, "execution")).toMatchObject({ path: "/execution/daily-log" });
        expect(stepOf(command({ type: "open_page", page: "my_sites", domain: "execution" }), siteStaff, "execution")).toMatchObject({ path: "/execution/sites" });
        // a site staff member's own pages are no admin's
        expect(stepOf(command({ type: "open_page", page: "daily_log", domain: "execution" }), superAdmin, "execution")).toBeNull();
    });

    it("opens the pages Proton couldn't reach before, for those who may", () => {
        expect(stepOf(command({ type: "open_page", page: "notifications", domain: "design" }), designAdmin, "design")).toMatchObject({ path: "/design/notifications" });
        expect(stepOf(command({ type: "open_page", page: "launcher" }), designAdmin, "design")).toMatchObject({ path: "/company" });
        expect(stepOf(command({ type: "open_page", page: "salaries" }), designAdmin, "design")).toBeNull();
        expect(stepOf(command({ type: "open_page", page: "proton_budget" }), superAdmin, "design")).toMatchObject({ path: "/company/proton" });
        expect(stepOf(command({ type: "open_page", page: "higgsfield_budget" }), superAdmin, "design")).toMatchObject({ path: "/company/higgsfield" });
        expect(stepOf(command({ type: "open_page", page: "higgsfield_budget" }), designAdmin, "design")).toBeNull();
    });
});

describe("Proton opening a page on what it means", () => {
    const DAYS = { from: "2026-11-01", to: "2026-11-30" };
    const path = (fields: Record<string, unknown>, who = superAdmin, current: "design" | null = "design") => {
        const step = stepOf(command(fields), who, current);
        return step?.kind === "go" ? step.path : null;
    };

    it.each([
        [{ page: "dashboard", domain: "design" }, "/design/overview?from=2026-11-01&to=2026-11-30"],
        [{ page: "financials", domain: "design", tab: "costs" }, "/design/financials?tab=costs&from=2026-11-01&to=2026-11-30"],
        [{ page: "reports", domain: "design", tab: "money" }, "/design/reports?tab=money&from=2026-11-01&to=2026-11-30"],
        [{ page: "company_overview" }, "/company/overview?from=2026-11-01&to=2026-11-30"],
        [{ page: "social_analytics" }, "/social/analytics?from=2026-11-01&to=2026-11-30"],
        [{ page: "social_ads" }, "/social/ads?from=2026-11-01&to=2026-11-30"],
        [{ page: "website_analytics" }, "/website/analytics?from=2026-11-01&to=2026-11-30"],
    ])("puts the days in the link of %j", (page, expected) => {
        expect(path({ type: "open_page", ...page, ...DAYS })).toBe(expected);
    });

    it("puts them on a project's contributors and timeline too, and on no page without a period", () => {
        expect(path({ type: "open_project", id: 42, domain: "design", section: "contributors", ...DAYS })).toBe("/design/projects/42?tab=contributors&from=2026-11-01&to=2026-11-30");
        expect(path({ type: "open_project", id: 42, domain: "design", section: "timeline", ...DAYS })).toBe("/design/projects/42?tab=timeline&from=2026-11-01&to=2026-11-30");
        expect(path({ type: "open_project", id: 42, domain: "design", section: "requirements", ...DAYS })).toBe("/design/projects/42?tab=requirements");
        expect(path({ type: "open_page", page: "projects", domain: "design", ...DAYS })).toBe("/design/projects");
    });

    it("leaves out days that aren't a period", () => {
        for (const days of [{ from: "2026-11-01" }, { from: "2026-11-30", to: "2026-11-01" }, { from: "2026-02-31", to: "2026-03-05" }, { from: "x&tab=billing", to: "2026-11-30" }])
            expect(path({ type: "open_page", page: "financials", domain: "design", ...days })).toBe("/design/financials");
    });

    it("narrows the reports to a project, a person or a month", () => {
        const reports = { type: "open_page", page: "reports", domain: "design" };
        expect(path({ ...reports, parentId: 42, personId: 9 })).toBe("/design/reports?project=42&person=9");
        expect(path({ ...reports, tab: "projects", parentId: 42, ...DAYS })).toBe("/design/reports?tab=projects&project=42&from=2026-11-01&to=2026-11-30");
        expect(path({ ...reports, tab: "utilization", year: 2026, month: 11 })).toBe("/design/reports?tab=utilization&month=2026-11");
        // a month is the utilization's own
        expect(path({ ...reports, tab: "projects", year: 2026, month: 11 })).toBe("/design/reports?tab=projects");
        expect(path({ ...reports, parentId: "42&tab=money", personId: -1 })).toBe("/design/reports");
    });

    it("opens the social analytics on one platform", () => {
        expect(path({ type: "open_page", page: "social_analytics", tab: "paid", option: "facebook" })).toContain("platform=facebook");
        expect(path({ type: "open_page", page: "social_analytics", option: "dark" })).toBe("/social/analytics");
    });

    it("carries the figure it means along with its part", () => {
        const strip = command({ type: "open_page", page: "financials", domain: "design", spot: "financials_figures", figure: "profit", ...DAYS });
        expect(spotOf(strip, superAdmin, "design")?.ask).toEqual({ spot: "financials_figures", row: null, figure: "profit", label: "It" });
        const here = command({ type: "show_spot", spot: "financials_figures", figure: "margin" });
        expect(stepOf(here, superAdmin, "design")).toMatchObject({ kind: "spot", ask: { spot: "financials_figures", figure: "margin" } });
    });
});

describe("Proton naming a part of the page (spots)", () => {
    it("open the page as before, and carry the part to scroll to", () => {
        const list = command({ type: "open_page", page: "clients", domain: "design", spot: "clients_list" });
        expect(stepOf(list, designAdmin, "design")).toEqual({ kind: "go", path: "/design/clients", label: "It" });
        expect(spotOf(list, designAdmin, "design")).toEqual({ ask: { spot: "clients_list", row: null, figure: null, label: "It" }, opens: null });
    });

    it("carry the row it means, and the record that row opens when the list doesn't show it", () => {
        const row = { kind: "client", id: 7, opens: command({ type: "open_client", id: 7, domain: "design", label: "Acme" }) };
        const list = command({ type: "open_page", page: "clients", domain: "design", spot: "clients_list", row });
        expect(spotOf(list, designAdmin, "design")).toEqual({
            ask: { spot: "clients_list", row: { kind: "client", id: 7 }, figure: null, label: "It" },
            opens: { kind: "go", path: "/design/clients/7", label: "Acme" },
        });
        // a record this person can't open stays closed: the scroll goes on, with no record to fall back to
        const hidden = command({ type: "open_page", page: "clients", domain: "design", spot: "clients_list", row: { ...row, opens: { ...row.opens, domain: "execution" } } });
        expect(spotOf(hidden, permissionsOf(personas.designEmployee), "design")?.opens).toBeNull();
    });

    it("scroll on the page the person is on, moving nowhere", () => {
        const here = command({ type: "show_spot", label: "the list of clients", spot: "clients_list" });
        expect(stepOf(here, designAdmin, "design")).toEqual({ kind: "spot", ask: { spot: "clients_list", row: null, figure: null, label: "the list of clients" } });
        // a show_spot without its part is nothing
        expect(stepOf(command({ type: "show_spot", spot: null }), designAdmin, "design")).toBeNull();
        expect(spotOf(command({ type: "open_page", page: "clients", domain: "design" }), designAdmin, "design")).toBeNull();
    });

    it("tell Proton which post, campaign, lead or job page the person is on", () => {
        expect(pageContextOf("/social/posts/5", "")).toMatchObject({ area: "social", page: "social_posts", entityType: "social_post", entityId: 5 });
        expect(pageContextOf("/social/campaigns/4", "")).toMatchObject({ page: "social_campaigns", entityType: "social_campaign", entityId: 4 });
        expect(pageContextOf("/leads/leads/9", "")).toMatchObject({ page: "lead_search_leads", entityType: "lead_search_lead", entityId: 9 });
        expect(pageContextOf("/talent/jobs/7", "")).toMatchObject({ page: "talent_jobs", entityType: "talent_job", entityId: 7 });
        // the lists themselves are no record
        expect(pageContextOf("/social/posts", "")).toMatchObject({ page: "social_posts", entityType: null, entityId: null });
        expect(pageContextOf("/social/posts/new", "")?.entityType).toBeNull();
    });
});
