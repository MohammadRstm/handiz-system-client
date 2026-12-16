import type { Schemas } from "@/api/types";
import { P } from "@/app/permissions/codes";
import type { Domain, Permissions } from "@/app/permissions/permissions";
import { canOpen, companyRoutes, socialRoutes, websiteRoutes } from "@/app/routing/routeTable";
import { previewPath } from "@/domains/design/projects/portal/previewApi";

export type ProtonSurface = NonNullable<Schemas["ProtonSurface"]>;

/** Where a surface opens: a route of this app (its own link opens it), or an opener a showing page registered. */
export type SurfaceTarget = { kind: "go"; path: string } | { kind: "opener"; id: string } | { kind: "log_work" };

/**
 * `itemId`: a project file, for its comments or its thread in the discussion. `current`: the business the person is
 * in, null outside one (the company area or a service's), undefined when not known.
 */
export type Ask = {
    p: Permissions; domain: Domain | null; current?: Domain | null; id: number | null; section: string | null; tab: string | null; itemId?: number | null;
    /** A day (YYYY-MM-DD) a new social media post starts on. */
    day?: string | null;
};

/** The settings sections and company tabs a link may name: the pages' own. */
const SETTINGS: Record<NonNullable<Schemas["ProtonSettingsSection"]>, true> = {
    general: true, time: true, finance: true, projects: true, notifications: true, teams: true, admins: true, data: true, labels: true, contact: true, types: true, media: true,
};
const COMPANY_TABS = ["overview", "forecast", "pipeline", "people", "teams", "meetings"] as const;

export const inArea = (a: Ask, path: string, allowed = true): SurfaceTarget | null =>
    allowed && a.domain && canOpen(a.p, a.domain, path.split("?")[0]) ? { kind: "go", path: `/${a.domain}/${path}` } : null;
export const inCompany = (a: Ask, path: string, allowed = true): SurfaceTarget | null =>
    allowed && companyRoutes.find((r) => r.path === path.split("?")[0])?.access(a.p) ? { kind: "go", path: `/company/${path}` } : null;
/** A project's Financials tab, on a site's overview part, where its money panels are. */
const moneyTab = (a: Ask) => (a.domain === "execution" ? "tab=financials&part=overview" : "tab=financials");
export const onRecord = (a: Ask, page: "projects" | "clients", query: string, allowed: boolean) =>
    a.id != null ? inArea(a, `${page}/${a.id}?${query}`, allowed) : null;
/** In the Website area, which isn't a business: for those who may enter it and open the page. */
export const inWebsite = (a: Ask, path: string, allowed = true): SurfaceTarget | null =>
    allowed && a.p.hasWebsiteArea && websiteRoutes.find((r) => r.path === path.split("?")[0])?.access(a.p) ? { kind: "go", path: `/website/${path}` } : null;
/** A Design project's files and client portal tabs: the page itself works out who may see which part. */
export const onDesignProject = (a: Ask, query: string, allowed = true) => (a.domain === "design" ? onRecord(a, "projects", query, allowed) : null);
const seesPortalFiles = (p: Permissions) => p.hasAny(P.CLIENT_PORTAL_MANAGE, P.CLIENT_ACCESS_MANAGE);

/**
 * A settings section where the person is: media in the Social media area's Settings; outside a business, the company's
 * Settings on the business asked for, for whoever has them; otherwise the business's own Settings.
 */
function settingsAt(a: Ask): SurfaceTarget | null {
    if (a.section == null || !Object.hasOwn(SETTINGS, a.section)) return null;
    const query = `settings?section=${a.section}`;
    if (a.section === "media") {
        return a.p.hasSocialArea && socialRoutes.find((r) => r.path === "settings")?.access(a.p) ? { kind: "go", path: `/social/${query}` } : null;
    }
    const company = a.current === null && a.domain ? inCompany(a, `${query}&domain=${a.domain}`) : null;
    return company ?? inArea(a, query);
}

/**
 * Every surface the API can name, and where it is here: the same permissions the page itself checks before it shows
 * the window, so Proton never gets further than the person would. The API's list (ProtonSurfaces.cs) is the same;
 * one-click confirm dialogs (complete, void, delete, deactivate, top-up) are on neither, so nothing can open them.
 */
export const SURFACES: Record<ProtonSurface, (a: Ask) => SurfaceTarget | null> = {
    new_project: (a) => inArea(a, "projects?new=1", a.p.has(P.PROJECT_CREATE)),
    new_client: (a) => inArea(a, "clients?new=1", a.p.has(P.CLIENT_CREATE)),
    // the Employees page is Design's: elsewhere people are invited from the company overview's People tab
    invite_person: (a) => inArea(a, "people?invite=1", a.p.has(P.EMPLOYEE_INVITE))
        ?? inCompany(a, "overview?tab=people&invite=1", a.p.hasAny(P.EMPLOYEE_INVITE, P.EMPLOYEE_INVITE_SUPER_ADMIN)),
    edit_project: (a) => onRecord(a, "projects", "details=1", a.p.has(P.PROJECT_EDIT)),
    edit_client: (a) => onRecord(a, "clients", "details=1", a.p.has(P.CLIENT_MANAGE)),
    project_report: (a) => onRecord(a, "projects", "report=1", a.domain === "design" && a.p.hasAll(P.FINANCIAL_VIEW, P.WORK_ENTRY_VIEW_ALL)),
    // the page's own rule: the customer payment saves with financial:write
    project_payment_terms: (a) => onRecord(a, "projects", "money=payment", a.domain === "design" && a.p.hasAll(P.FINANCIAL_VIEW, P.FINANCIAL_WRITE, P.PROJECT_EDIT)),
    // a site records its costs in its Expenses list, so only a Design project has this window
    add_project_expense: (a) => onRecord(a, "projects", "money=expense", a.domain === "design" && a.p.hasAll(P.FINANCIAL_VIEW, P.EXPENSE_MANAGE)),
    site_pricing: (a) => onRecord(a, "projects", "money=pricing", a.domain === "execution" && a.p.hasAll(P.FINANCIAL_VIEW, P.PROJECT_PRICING_MANAGE)),
    new_invoice: (a) => onRecord(a, "projects", "invoice=new", a.p.hasAll(P.FINANCIAL_VIEW, P.INVOICE_CREATE)),
    // ?pay=1, or ?pay=<invoice> to pay one invoice
    record_payment: (a) => onRecord(a, "projects", `pay=${a.itemId ?? 1}`, a.p.hasAll(P.FINANCIAL_VIEW, P.PAYMENT_RECORD)),
    // admins set meetings from their Overview's Meetings tab, super admins from the company overview's
    new_meeting: (a) => (!a.p.isAdmin ? inArea(a, "meetings?new=1", a.p.hasAny(P.MEETING_CREATE, P.MEETING_MANAGE))
        : a.p.isSuperAdmin ? inCompany(a, "overview?tab=meetings&new=1", a.p.has(P.MEETING_MANAGE))
            : inArea(a, "overview?tab=meetings&new=1", a.p.has(P.MEETING_MANAGE))),
    add_company_expense: (a) => inCompany(a, "overhead?add=1", a.p.has(P.OVERHEAD_MANAGE)),
    message_person: (a) => (a.id != null ? inArea(a, `messages?with=${a.id}`) : null),
    message_team: (a) => (a.id != null ? inArea(a, `messages?group=${a.id}`) : null),
    log_work: (a) => (a.domain === "design" && a.p.canSeeDomain("design") && a.p.has(P.WORK_ENTRY_CREATE) ? { kind: "log_work" } : null),
    report_bug: () => ({ kind: "opener", id: "report_bug" }),
    settings_section: settingsAt,
    company_overview_tab: (a) => (COMPANY_TABS.includes(a.tab as never) ? inCompany(a, a.tab === "overview" ? "overview" : `overview?tab=${a.tab}`) : null),
    // the company calendar: a month's view offers adding a holiday to whoever sets the working time
    holidays: (a) => inCompany(a, "calendar"),
    new_website_project: (a) => inWebsite(a, "projects?new=1", a.p.has(P.WEBSITE_MANAGE)),
    // whoever only sees the website gets the project's form to read
    edit_website_project: (a) => (a.id != null ? inWebsite(a, `projects?project=${a.id}`) : null),
    invite_website_staff: (a) => inWebsite(a, "staff?invite=1", a.p.hasAny(P.EMPLOYEE_INVITE, P.EMPLOYEE_INVITE_SUPER_ADMIN)),
    file_comments: (a) => (a.itemId != null ? onDesignProject(a, `tab=files&comments=${a.itemId}`, a.p.has(P.PROJECT_VIEW)) : null),
    // a file to look at: the files tab opens it (a picture or video in the lightbox, anything else with Open and Download)
    view_project_file: (a) => (a.itemId != null ? onDesignProject(a, `tab=files&view=${a.itemId}`, a.p.has(P.PROJECT_VIEW)) : null),
    // the discussion is for whoever takes part in it, which only the server knows: the tab shows it to them alone
    portal_discussion: (a) => onDesignProject(a, `tab=portal&part=discussion${a.itemId != null ? `&item=${a.itemId}` : ""}`),
    // an Execution client site's BOQ, opened in its editor, and its pocket money windows: the page shows them to whoever sees its money
    view_boq: (a) => (a.domain === "execution" && a.itemId != null
        ? onRecord(a, "projects", `tab=financials&part=boqs&boq=${a.itemId}`, a.p.hasAny(P.BOQ_CREATE, P.FINANCIAL_VIEW, P.PROJECT_PRICING_MANAGE))
        : null),
    to_pocket: (a) => onRecord(a, "projects", "money=to-pocket", a.domain === "execution" && a.p.has(P.FINANCIAL_VIEW)),
    ask_pocket: (a) => onRecord(a, "projects", "money=ask-pocket", a.domain === "execution" && a.p.has(P.FINANCIAL_VIEW)),
    // a Design client project's departments window: the page shows it while the project is open to whoever may edit it
    project_departments: (a) => onDesignProject(a, "departments=edit", a.p.has(P.PROJECT_EDIT)),
    // a project's windows that have their own link: the page shows each to whoever it offers it to
    project_progress: (a) => onRecord(a, "projects", "progress=1", a.p.has(P.PROJECT_EDIT)),
    payment_history: (a) => onRecord(a, "projects", "money=history", a.p.has(P.FINANCIAL_VIEW)),
    project_client: (a) => onRecord(a, "projects", "money=client", a.domain === "design" && a.p.hasAll(P.FINANCIAL_VIEW, P.PROJECT_EDIT)),
    blocked_change: (a) => (a.itemId != null ? onRecord(a, "projects", `blocked=${a.itemId}`, a.p.has(P.FINANCIAL_VIEW)) : null),
    project_about: (a) => onRecord(a, "projects", "about=1", true),
    view_invoice: (a) => (a.itemId != null ? onRecord(a, "projects", `invoice=${a.itemId}`, a.p.has(P.FINANCIAL_VIEW)) : null),
    send_invoice: (a) => (a.itemId != null ? onRecord(a, "projects", `send=${a.itemId}`, a.p.hasAll(P.FINANCIAL_VIEW, P.INVOICE_SEND)) : null),
    auto_invoice: (a) => onRecord(a, "projects", "invoice=auto", a.p.hasAll(P.FINANCIAL_VIEW, P.INVOICE_CREATE, P.INVOICE_SEND)),
    view_receipt: (a) => (a.itemId != null ? onRecord(a, "projects", `receipt=${a.itemId}`, a.p.hasAll(P.FINANCIAL_VIEW, P.PAYMENT_RECORD)) : null),
    // a project's cost budget (set or revise, and its versions) on its Financials, a site's on the overview part
    project_budget: (a) => onRecord(a, "projects", `${moneyTab(a)}&budget=set`,
        a.p.has(P.FINANCIAL_VIEW) && a.p.has(a.domain === "execution" ? P.PROJECT_PRICING_MANAGE : P.FINANCIAL_WRITE)),
    budget_history: (a) => onRecord(a, "projects", `${moneyTab(a)}&budget=history`, a.p.has(P.FINANCIAL_VIEW)),
    // a Design client project's variation orders: a new one, or sending one to the client
    new_design_vo: (a) => onDesignProject(a, "tab=vos&vo=new", a.p.hasAll(P.FINANCIAL_VIEW, P.FINANCIAL_WRITE)),
    send_design_vo: (a) => (a.itemId != null ? onDesignProject(a, `tab=vos&vo=${a.itemId}`, a.p.hasAll(P.FINANCIAL_VIEW, P.FINANCIAL_WRITE)) : null),
    // what the company takes of a client site's supervision
    supervision_taken: (a) => (a.domain === "execution"
        ? onRecord(a, "projects", "tab=financials&part=supervision&supervision=record", a.p.hasAll(P.FINANCIAL_VIEW, P.PAYMENT_RECORD))
        : null),
    // one's own permissions: an employee's profile in their business, everyone else's in the company area
    my_access: (a) => inArea(a, "profile?access=1") ?? inCompany(a, "profile?access=1"),
    // the chats everyone has: a chat group the person is in, and the announcements
    message_group: (a) => (a.itemId != null ? inArea(a, `messages?custom=${a.itemId}`) : null),
    announcements: (a) => inArea(a, "messages?announcements=1"),
    // the Social media area's new post form, on a day and in a campaign when named
    new_social_post: (a) => {
        const query = [a.day && /^\d{4}-\d{2}-\d{2}$/.test(a.day) ? `day=${a.day}` : null, a.itemId != null ? `campaign=${a.itemId}` : null].filter(Boolean).join("&");
        return a.p.hasSocialArea && a.p.has(P.SOCIAL_MANAGE) && socialRoutes.find((r) => r.path === "posts/new")?.access(a.p)
            ? { kind: "go", path: `/social/posts/new${query ? `?${query}` : ""}` } : null;
    },
    // the preview has a page of its own, outside the app's shell
    portal_preview: (a) => (a.domain === "design" && a.id != null && a.p.canSeeDomain("design") && seesPortalFiles(a.p) ? { kind: "go", path: previewPath(a.id) } : null),
};
