import { useLocation } from "react-router";
import type { Schemas } from "@/api/types";
import { useOpenSurface } from "@/shared/components/Overlays/assistantLayer";
import { useScreen, type OnScreen } from "@/shared/utils/protonScreen";
import { SURFACES } from "./surfaces";

export type ProtonPageContext = Schemas["ProtonPageContext"];

type Page = NonNullable<Schemas["ProtonPage"]>;
type Section = NonNullable<Schemas["ProtonProjectSection"]>;
type Part = NonNullable<Schemas["ProtonProjectPart"]>;

const DOMAIN_PAGES: Record<string, Page> = {
    overview: "dashboard", projects: "projects", clients: "clients", people: "people",
    financials: "financials", meetings: "meetings", activity: "activity", reports: "reports",
    settings: "settings", notifications: "notifications", messages: "messages", help: "help",
    "my-work": "my_work", profile: "my_profile", calendar: "calendar",
    pocket: "pocket", "site-logs": "site_logs", "daily-log": "daily_log", sites: "my_sites",
    "time-off": "my_time_off", advances: "my_advances", assistant: "assistant",
};
const COMPANY_PAGES: Record<string, Page> = {
    "": "launcher", overview: "company_overview", overhead: "company_expenses", schedules: "schedules", salaries: "salaries",
    "project-pay": "project_pay", proton: "proton_budget", higgsfield: "higgsfield_budget", settings: "company_settings", profile: "company_profile",
    notifications: "notifications", messages: "messages", help: "help",
    "time-off": "time_off", reports: "company_reports", calendar: "company_calendar", advances: "my_advances", assistant: "assistant",
};
const WEBSITE_PAGES: Record<string, Page> = {
    projects: "website_projects", analytics: "website_analytics", services: "website_services", locations: "website_locations",
    contact: "website_contact", site: "website_site", staff: "website_staff", profile: "company_profile",
    notifications: "notifications", messages: "messages", help: "help", settings: "website_settings", advances: "my_advances",
};
const SOCIAL_PAGES: Record<string, Page> = {
    calendar: "social_calendar", posts: "social_posts", library: "social_library", campaigns: "social_campaigns", accounts: "social_accounts", analytics: "social_analytics",
    ads: "social_ads", leads: "social_leads", enquiries: "social_enquiries", assistant: "assistant", advances: "my_advances",
};
const LEADS_PAGES: Record<string, Page> = {
    opportunities: "opportunities", leads: "lead_search_leads", searches: "lead_search_searches", setup: "lead_search_setup", profile: "company_profile",
    notifications: "notifications", messages: "messages", help: "help",
};
const TALENT_PAGES: Record<string, Page> = {
    jobs: "talent_jobs", applicants: "talent_applicants", profile: "company_profile", notifications: "notifications", messages: "messages", help: "help",
    staff: "talent_staff", settings: "talent_settings", advances: "my_advances",
};
const RECORDS: Record<string, Schemas["ProtonRefType"]> = { projects: "project", clients: "client", people: "person" };
/** One record of a service area's, by its page: Proton scrolls to the parts of these pages too (22 Dec 2026). */
const AREA_RECORDS: Partial<Record<string, Record<string, Schemas["ProtonRefType"]>>> = {
    social: { posts: "social_post", campaigns: "social_campaign" },
    leads: { leads: "lead_search_lead", opportunities: "opportunity" },
    talent: { jobs: "talent_job" },
};
const SECTIONS: readonly Section[] = ["financials", "payments", "vos", "insights", "overview", "analytics", "contributors", "requirements", "timeline", "meetings", "files", "portal", "boa"];
const PARTS: Partial<Record<Section, readonly Part[]>> = {
    files: ["presentation", "model", "drawing"],
    portal: ["presentation", "model", "drawing", "access", "discussion"],
};
/** An Execution site's Financials parts; ground labour is the expenses part's labour view. */
const SITE_PARTS: readonly Part[] = ["overview", "payments", "accounts", "boqs", "supervision", "expenses", "labour", "staff"];
const isId = (v: string | null | undefined): v is string => v != null && /^\d+$/.test(v);

/**
 * Where a path is, by meaning: area, page, the record and tab it shows, the known window open on it, and what the page
 * reports of itself (its tab, and the days its figures cover). Nothing else of the page is sent: no field, no value.
 */
export function pageContextOf(pathname: string, search: string, surface: string | null = null, screen: OnScreen = {}): ProtonPageContext | null {
    const [area, page, id] = pathname.split("/").filter(Boolean);
    if (area !== "design" && area !== "execution" && area !== "company" && area !== "website" && area !== "social" && area !== "leads" && area !== "talent") return null;
    const pages = area === "company" ? COMPANY_PAGES : area === "website" ? WEBSITE_PAGES : area === "social" ? SOCIAL_PAGES : area === "leads" ? LEADS_PAGES : area === "talent" ? TALENT_PAGES : DOMAIN_PAGES;
    const known = pages[page ?? ""] ?? null;
    const query = new URLSearchParams(search);
    const tab = query.get("tab");
    const records = area === "design" || area === "execution" ? RECORDS : AREA_RECORDS[area] ?? {};
    const entityType = isId(id) ? records[page ?? ""] ?? null : null;
    // a site's page opens on its Financials tab, where everything about the site is a part
    const site = entityType === "project" && area === "execution";
    const section = entityType === "project" && SECTIONS.includes(tab as Section) ? (tab as Section) : site && tab == null ? "financials" : null;
    const asked = site && query.get("part") === "expenses" && query.get("view") === "labour" ? "labour" : query.get("part");
    const part = !section ? null : site && section === "financials" ? SITE_PARTS.find((p) => p === asked) ?? null
        : PARTS[section]?.find((p) => p === asked) ?? null;
    // an open chat, by id only: who it is with, or which team; or a website project, open in its form
    const shown = known === "messages" ? ([["person", query.get("with")], ["team", query.get("group")]] as const).find(([, v]) => isId(v))
        : known === "website_projects" && isId(query.get("project")) ? (["website_project", query.get("project")] as const)
        : undefined;
    return {
        area,
        page: known,
        entityType: shown ? shown[0] : entityType,
        entityId: shown ? Number(shown[1]) : entityType ? Number(id) : null,
        section,
        part,
        surface: surface != null && Object.hasOwn(SURFACES, surface) ? (surface as keyof typeof SURFACES) : null,
        tab: screen.tab ?? null,
        companyTab: screen.companyTab ?? null,
        from: screen.from ?? null,
        to: screen.to ?? null,
    };
}

/** The page the person is on now, sent with each question so "it" and "this project" make sense to Proton. */
export function useProtonPageContext(): ProtonPageContext | null {
    const { pathname, search } = useLocation();
    return pageContextOf(pathname, search, useOpenSurface(), useScreen());
}
