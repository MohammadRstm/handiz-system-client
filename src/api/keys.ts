import { useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useCallback } from "react";

/*
 * Every query key starts with its area ("projects", "clients", …), so a change can refresh an area, or one
 * record in it, by prefix. Mutations list what they touch with useInvalidate.
 */

export const keys = {
    projects: {
        all: ["projects"] as const,
        list: (params: object) => ["projects", "list", params] as const,
        totals: (params: object) => ["projects", "totals", params] as const,
        counts: (domain: string) => ["projects", "counts", domain] as const,
        /** The project form's suggested code, and who has the one typed: refreshed by every project change. */
        nextCode: (domain: string, check: string, projectId: number | null) => ["projects", "next-code", domain, check, projectId] as const,
        detail: (id: number) => ["projects", "detail", id] as const,
        /** The colour picker's thirty colours and who has each: refreshed by every project change. */
        colors: (domain: string) => ["projects", "colors", domain] as const,
        /** Its profitability and its what-ifs: under the project, so every change to it refreshes them. */
        insights: (id: number) => ["projects", "detail", id, "insights"] as const,
        scenario: (id: number, levers: object) => ["projects", "detail", id, "insights", "scenario", levers] as const,
        /** Its cost budget, each line against what it has cost: under the project, so every change to its costs refreshes it. */
        budget: (id: number) => ["projects", "detail", id, "budget"] as const,
        /** A site's progress by value on a day (or every day, without one): under its BOQs, so agreeing or withdrawing one refreshes it. */
        boqProgress: (id: number, asOf?: string) => ["projects", "detail", id, "boqs", "progress", ...(asOf ? [asOf] : [])] as const,
    },
    /** Orders to suppliers, kept under Execution projects: the caller's own, or everyone's with supplier_order:manage. */
    supplierOrders: {
        all: ["supplier-orders"] as const,
        list: (params: object) => ["supplier-orders", "list", params] as const,
        detail: (id: number) => ["supplier-orders", "detail", id] as const,
        projects: () => ["supplier-orders", "projects"] as const,
        rate: (date: string) => ["supplier-orders", "rate", date] as const,
    },
    /** The Execution client sites a BOQ author writes drafts for. */
    boqSites: {
        all: ["boq-sites"] as const,
        list: () => ["boq-sites", "list"] as const,
        detail: (id: number) => ["boq-sites", "detail", id] as const,
    },
    requirements: {
        all: ["requirements"] as const,
        project: (projectId: number) => ["requirements", projectId] as const,
        mine: ["requirements", "mine"] as const,
        /** The work the person handed out: under requirements, so any change to one refreshes it. */
        handedOut: (domain: string) => ["requirements", "handed-out", domain] as const,
    },
    boa: {
        project: (projectId: number) => ["boa", projectId] as const,
    },
    meetings: {
        all: ["meetings"] as const,
        list: (params: object) => ["meetings", "list", params] as const,
        project: (projectId: number) => ["meetings", "project", projectId] as const,
        invitees: (projectId: number) => ["meetings", "invitees", projectId] as const,
    },
    clients: {
        all: ["clients"] as const,
        list: (params: object) => ["clients", "list", params] as const,
        overview: (domain: string) => ["clients", "overview", domain] as const,
        detail: (id: number) => ["clients", "detail", id] as const,
    },
    employees: {
        all: ["employees"] as const,
        list: (params: object) => ["employees", "list", params] as const,
    },
    /** Someone's own salary advances. Everyone's sit under Salaries (["company", "salaries", "advances"]). */
    advances: {
        mine: ["advances", "mine"] as const,
    },
    /** Company holidays: everyone reads them, super admins set them on the company calendar. */
    holidays: {
        all: ["holidays"] as const,
        year: (year: number) => ["holidays", "year", year] as const,
        hours: (days: string) => ["holidays", "hours", days] as const,
    },
    timeOff: {
        all: ["time-off"] as const,
        mine: () => ["time-off", "mine"] as const,
        list: (view: string, page: number) => ["time-off", "list", view, page] as const,
        away: (from: string, to: string) => ["time-off", "away", from, to] as const,
    },
    pocket: {
        all: ["pocket"] as const,
        summary: () => ["pocket", "summary"] as const,
        entries: (params: object) => ["pocket", "entries", params] as const,
    },
    finance: {
        all: ["finance"] as const,
        overview: (domain: string, params: object) => ["finance", domain, "overview", params] as const,
        summary: (domain: string, params: object) => ["finance", domain, "summary", params] as const,
        clients: (domain: string) => ["finance", domain, "clients"] as const,
        monthly: (domain: string, months: number) => ["finance", domain, "monthly", months] as const,
        projects: (domain: string) => ["finance", domain, "projects"] as const,
        billing: (domain: string, months: number) => ["finance", domain, "billing", months] as const,
        attention: (domain: string) => ["finance", domain, "attention"] as const,
        costs: (domain: string, params: object) => ["finance", domain, "costs", params] as const,
        /** Its projects' risks and its spending trends: under the domain's money, so every change to it refreshes them. */
        risks: (domain: string) => ["finance", domain, "insights", "risks"] as const,
        expenseTrends: (domain: string, months: number) => ["finance", domain, "insights", "expenses", months] as const,
        /** Its labour cost and hours by month, project and department. Built from logged work too, which refreshes the finance keys. */
        labour: (domain: string, months: number) => ["finance", domain, "insights", "labour", months] as const,
        /** The company's cash ahead: under the money, so every change to a payment, invoice or cost refreshes it. */
        forecast: (months: number) => ["finance", "company", "insights", "forecast", months] as const,
        /** The company's pipeline: under the money, so a payment, an invoice or an agreed price refreshes it. */
        pipeline: () => ["finance", "company", "insights", "pipeline"] as const,
    },
    /** A person's own work: their day, entries, summaries, overtime, hours and pay. */
    work: {
        all: ["work"] as const,
        myProjects: ["work", "projects"] as const,
        myProject: (projectId: number) => ["work", "project", projectId] as const,
        day: (date: string) => ["work", "day", date] as const,
        schedule: (date: string) => ["work", "schedule", date] as const,
        summary: (params: object) => ["work", "summary", params] as const,
        entries: (params: object) => ["work", "entries", params] as const,
        overtime: (month: string) => ["work", "overtime", month] as const,
        preview: (body: object) => ["work", "preview", body] as const,
        hours: ["work", "hours"] as const,
        requirements: ["work", "requirements"] as const,
        /** Reports are built from logged work, so they refresh with it. */
        report: (params: object) => ["work", "report", params] as const,
        reportEntries: (params: object) => ["work", "report-entries", params] as const,
        /** The company calendar: everyone's Design hours, a year at a time and one day in full. */
        companyYear: (year: number) => ["work", "company-calendar", year] as const,
        companyDay: (day: string) => ["work", "company-calendar", "day", day] as const,
        /** The Reports page's utilization: a month's logged against expected hours, which excuses change as well. */
        utilization: (month: string) => ["work", "utilization", month] as const,
    },
    settings: {
        domain: (domain: string) => ["settings", "domain", domain] as const,
    },
    /** The company's account labels, with or without the archived ones. */
    accountLabels: {
        all: ["account-labels"] as const,
        list: (includeArchived: boolean) => ["account-labels", includeArchived] as const,
    },
    /** The company's project types (Villa, Apartment…), with or without the archived ones. */
    projectTypes: {
        all: ["project-types"] as const,
        list: (includeArchived: boolean) => ["project-types", includeArchived] as const,
    },
    activity: { all: ["activity"] as const },
    dashboard: {
        all: ["dashboard"] as const,
        overview: (period: string) => ["dashboard", "overview", period] as const,
        domain: (domain: string) => ["dashboard", domain] as const,
        deadlines: (domain: string) => ["dashboard", domain, "deadlines"] as const,
        /** The employees who have logged nothing this week, with who was reminded today. */
        notLogging: ["dashboard", "not-logging"] as const,
        /** Who of a business is overloaded and who has room, for everyone or one department (0). */
        workload: (domain: string, teamId: number | null) => ["dashboard", domain, "workload", teamId ?? 0] as const,
    },
    /** The Social media area: the media settings, the Meta connection with its accounts, the media library and the posts. */
    social: {
        all: ["social"] as const,
        settings: ["social", "settings"] as const,
        connection: ["social", "connection"] as const,
        /** The tagged links to one page of the website, for a campaign or (0) the bio. */
        links: (campaignId: number | null, path: string) => ["social", "links", campaignId ?? 0, path] as const,
        assets: {
            all: ["social", "assets"] as const,
            /** Every page of the library's list, whatever it was searched for. */
            lists: ["social", "assets", "list"] as const,
            list: (params: object) => ["social", "assets", "list", params] as const,
            one: (id: number) => ["social", "assets", id] as const,
            websitePictures: ["social", "assets", "website-pictures"] as const,
            /** A Design project's pictures the library can take. */
            projectPictures: (projectId: number) => ["social", "assets", "project-pictures", projectId] as const,
        },
        /** What Higgsfield is asked to make from library pictures, and what making something would cost. */
        generations: {
            all: ["social", "generations"] as const,
            list: ["social", "generations", "list"] as const,
            estimate: (kind: string, durationSeconds: number | null) => ["social", "generations", "estimate", kind, durationSeconds ?? 0] as const,
            /** The company's page of Higgsfield's spending and its cap. */
            budget: ["social", "generations", "budget"] as const,
        },
        /** Prompts people saved for Higgsfield, one recipe each. */
        prompts: {
            all: ["social", "prompts"] as const,
            list: (kind: string) => ["social", "prompts", kind] as const,
        },
        posts: {
            all: ["social", "posts"] as const,
            /** Every page of the posts list, whatever status it was narrowed to. */
            lists: ["social", "posts", "list"] as const,
            list: (params: object) => ["social", "posts", "list", params] as const,
            one: (id: number) => ["social", "posts", id] as const,
            /** What the composer offers: the accounts and where they take posts, the limits and the kinds of content in use. */
            options: ["social", "posts", "options"] as const,
        },
        /** The campaigns: the Campaigns page's list, and one campaign with its posts. */
        campaigns: {
            all: ["social", "campaigns"] as const,
            list: ["social", "campaigns", "list"] as const,
            one: (id: number) => ["social", "campaigns", id] as const,
        },
        /** What could be posted about: website projects nobody planned posts for, and the holidays coming up. */
        ideas: ["social", "ideas"] as const,
        /** The posts calendar: the days it was asked for, and the Instagram grid. */
        calendar: {
            all: ["social", "calendar"] as const,
            range: (from: string, to: string) => ["social", "calendar", "range", from, to] as const,
            grid: ["social", "calendar", "grid"] as const,
        },
        /** Proton planning the calendar: the run going or last finished, and what a run would take. */
        planRuns: {
            all: ["social", "plan-runs"] as const,
            current: ["social", "plan-runs", "current"] as const,
            estimate: (campaignIds: number[], withMedia = false) => ["social", "plan-runs", "estimate", campaignIds, withMedia] as const,
        },
        /** How the posts and accounts do: a span's report, and one post's figures. */
        analytics: {
            all: ["social", "analytics"] as const,
            overview: (from: string, to: string, platform: string) => ["social", "analytics", "overview", from, to, platform] as const,
            content: (from: string, to: string, platform: string) => ["social", "analytics", "content", from, to, platform] as const,
            audience: (from: string, to: string, platform: string) => ["social", "analytics", "audience", from, to, platform] as const,
            publishing: (from: string, to: string, platform: string) => ["social", "analytics", "publishing", from, to, platform] as const,
            campaigns: (from: string, to: string, platform: string) => ["social", "analytics", "campaigns", from, to, platform] as const,
            findings: (from: string, to: string, platform: string) => ["social", "analytics", "findings", from, to, platform] as const,
            outcomes: (from: string, to: string, platform: string) => ["social", "analytics", "outcomes", from, to, platform] as const,
            post: (postId: number) => ["social", "analytics", "post", postId] as const,
            /** Not under `all`: reading the figures again doesn't change which ones the platforms give. */
            metricChecks: ["social", "metric-checks"] as const,
        },
        /** The company's Meta ads: a period's campaigns, one campaign, and what a boost can choose from. */
        ads: {
            all: ["social", "ads"] as const,
            list: (params: object) => ["social", "ads", "list", params] as const,
            one: (id: number) => ["social", "ads", id] as const,
            targeting: (kind: string, q: string) => ["social", "ads", "targeting", kind, q] as const,
            leadForms: ["social", "ads", "lead-forms"] as const,
            /** The posts most worth boosting, by the company's mark. */
            suggestions: ["social", "ads", "suggestions"] as const,
            /** The Analytics workspace's Paid media tab; under ads so reading the ad account asks for it again. */
            paid: (from: string, to: string, platform: string) => ["social", "ads", "paid", from, to, platform] as const,
        },
        /** Who wrote through the website's contact form: a page of them, and one with its whole message. */
        enquiries: {
            all: ["social", "enquiries"] as const,
            list: (params: object) => ["social", "enquiries", "list", params] as const,
            one: (id: number) => ["social", "enquiries", id] as const,
        },
        /** Who filled in the company's ad forms: a page of them, and one with its answers. */
        leads: {
            all: ["social", "leads"] as const,
            list: (params: object) => ["social", "leads", "list", params] as const,
            one: (id: number) => ["social", "leads", id] as const,
        },
    },
    /** Lead Search: its leads, its searches and deeper looks with the next search's estimate, and its profile and objectives. */
    leadSearch: {
        all: ["lead-search"] as const,
        leads: {
            all: ["lead-search", "leads"] as const,
            list: (params: object) => ["lead-search", "leads", "list", params] as const,
            one: (id: number) => ["lead-search", "leads", id] as const,
        },
        searches: {
            all: ["lead-search", "searches"] as const,
            list: (params: object) => ["lead-search", "searches", "list", params] as const,
            one: (id: number) => ["lead-search", "searches", id] as const,
            estimate: ["lead-search", "searches", "estimate"] as const,
        },
        settings: ["lead-search", "settings"] as const,
        objectives: ["lead-search", "objectives"] as const,
    },
    /** The Talent area: the jobs, and the people who applied with their CVs. */
    talent: {
        all: ["talent"] as const,
        /** Every job, and one job under it (so a change to the jobs refreshes both). */
        jobs: ["talent", "jobs"] as const,
        job: (id: number) => ["talent", "jobs", id] as const,
        applications: {
            all: ["talent", "applications"] as const,
            list: (jobId: number | null) => ["talent", "applications", "list", jobId] as const,
            one: (id: number) => ["talent", "applications", id] as const,
        },
        /** A CV's file, read once while its window is open: kept apart, so saving a status doesn't load it again. */
        cv: (id: number) => ["talent", "cv", id] as const,
    },
    search: (q: string) => ["search", q] as const,
    /** Whether this browser gets the signed-in person's notifications (app/pwa/push.ts). */
    webPush: {
        all: ["web-push"] as const,
        state: (userId: number) => ["web-push", userId] as const,
    },
};

/** Refreshes every query under these prefixes (active ones refetch now, the rest when next shown). */
export function useInvalidate() {
    const queryClient = useQueryClient();
    return useCallback(
        (...prefixes: QueryKey[]) => Promise.all(prefixes.map((queryKey) => queryClient.invalidateQueries({ queryKey }))),
        [queryClient],
    );
}
