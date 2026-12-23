import type { ReactNode } from "react";
import { matchPath } from "react-router";
import { P } from "@/app/permissions/codes";
import type { Domain, Permissions } from "@/app/permissions/permissions";
import type { IconName } from "@/shared/icons/icons";
import {
    ActivityPage,
    AssignedRequirementsPage,
    BoqSitePage,
    BoqSitesPage,
    CalendarPage,
    ClientPage,
    ClientsPage,
    CompanyExpensesPage,
    DailyLogPage,
    MySitesPage,
    SupplierOrderPage,
    SupplierOrdersPage,
    SiteLogsPage,
    PocketPage,
    CompanyOverviewPage,
    CompanyCalendarPage,
    CompanyReportsPage,
    CompanyProfilePage,
    MySalaryAdvancesPage,
    CompanySettingsPage,
    FinancialsRoute,
    HelpPage,
    LeadSearchLeadPage,
    LeadSearchLeadsPage,
    LeadSearchSearchesPage,
    LeadSearchSetupPage,
    LogHoursPage,
    MeetingsPage,
    MessagesPage,
    ProtonPage,
    MyProfilePage,
    MyWorkRoute,
    NotLoggingPage,
    NotificationsPage,
    OverviewRoute,
    PeoplePage,
    PersonProfilePage,
    ProjectPayPage,
    ProjectRoute,
    ProjectsPage,
    ProtonBudgetPage,
    HiggsfieldBudgetPage,
    ReportsPage,
    SalariesPage,
    SchedulesPage,
    TimeOffPage,
    CompanyTimeOffPage,
    SettingsPage,
    SocialAccountsPage,
    SocialAdPage,
    SocialAdsPage,
    SocialAnalyticsPage,
    SocialCalendarPage,
    SocialCampaignPage,
    SocialCampaignsPage,
    SocialEnquiriesPage,
    SocialLeadsPage,
    SocialLibraryPage,
    SocialPostPage,
    SocialPostsPage,
    SocialSettingsPage,
    SocialStaffPage,
    TalentApplicantsPage,
    TalentJobPage,
    TalentJobsPage,
    TalentSettingsPage,
    TalentStaffPage,
    WebsiteAnalyticsPage,
    WebsiteContactPage,
    WebsiteLocationsPage,
    WebsiteProjectsPage,
    WebsiteServicesPage,
    WebsiteSettingsPage,
    WebsiteSitePage,
    WebsiteStaffPage,
    WorkloadPage,
    HandedOutPage,
} from "./pages";
import MovedWebsite from "./MovedWebsite";

/*
 * Every screen, once. A route names the page an admin sees and the page an employee sees, what each needs,
 * and its place in the sidebar. A page that has only an admin version is the one an employee gets too, as
 * soon as their permissions allow it: what they see in it then follows their permissions, part by part. The
 * route guard and the sidebar both read this table, so a nav item and the route behind it can never disagree.
 *
 * Access here decides what the client shows; the API checks every request again.
 */

export type AccessContext = { p: Permissions; domain: Domain };
export type AccessRule = (ctx: AccessContext) => boolean;

export type RoutePage = { element: ReactNode; access: AccessRule };

export type NavEntry = {
    label: string | ((domain: Domain) => string);
    icon: IconName;
    /** Under the "Workspace" heading. */
    section?: "workspace";
    /** A count next to the label. */
    count?: "projects" | "clients" | "people";
};

export type DomainRoute = {
    path: string;
    /** Which nav item lights up; defaults to the first segment of the path. */
    navKey?: string;
    nav?: NavEntry;
    admin?: RoutePage;
    employee?: RoutePage;
};

export type CompanyRoute = {
    path: string;
    navKey?: string;
    nav?: NavEntry;
    element: ReactNode;
    access: (p: Permissions) => boolean;
};

const signedIn: AccessRule = () => true;
const all = (...codes: Parameters<Permissions["hasAll"]>): AccessRule => ({ p }) => p.hasAll(...codes);
const any = (...codes: Parameters<Permissions["hasAny"]>): AccessRule => ({ p }) => p.hasAny(...codes);
const designOnly = (rule: AccessRule): AccessRule => (ctx) => ctx.domain === "design" && rule(ctx);
const executionOnly = (rule: AccessRule): AccessRule => (ctx) => ctx.domain === "execution" && rule(ctx);
/** Writes BOQ drafts but doesn't manage pricing: whoever manages it uses the site's own page. */
const boqAuthor: AccessRule = ({ p }) => p.has(P.BOQ_CREATE) && !p.has(P.PROJECT_PRICING_MANAGE);

export const domainRoutes: DomainRoute[] = [
    {
        // a Design employee's start page (Home): Log work, their week and their open requirements
        path: "log-hours",
        nav: { label: "Home", icon: "home" },
        employee: { element: <LogHoursPage />, access: designOnly(all(P.WORK_ENTRY_VIEW_OWN)) },
    },
    {
        // an Execution site staff member's home: what happened on their sites, one log at a time
        path: "daily-log",
        nav: { label: "Daily log", icon: "file" },
        employee: { element: <DailyLogPage />, access: executionOnly(all(P.SITE_LOG_CREATE)) },
    },
    {
        path: "sites",
        nav: { label: "My sites", icon: "projects" },
        employee: { element: <MySitesPage />, access: executionOnly(any(P.SITE_LOG_CREATE, P.LABOUR_REPORT_CREATE)) },
    },
    {
        path: "overview",
        nav: { label: (d) => (d === "execution" ? "Dashboard" : "Overview"), icon: "overview" },
        admin: { element: <OverviewRoute />, access: all(P.REPORT_VIEW) },
    },
    {
        // the employees who have logged nothing this week, reached from the Overview's Needs attention
        path: "overview/not-logging",
        navKey: "overview",
        admin: { element: <NotLoggingPage />, access: designOnly(all(P.REPORT_VIEW)) },
    },
    {
        // who is overloaded and who has room, by the API's rules, reached from the Overview (Execution's Dashboard)
        path: "overview/workload",
        navKey: "overview",
        admin: { element: <WorkloadPage />, access: all(P.REPORT_VIEW) },
    },
    {
        // the requirements the person added and gave to someone, late first, reached from the Overview (Execution's Dashboard)
        path: "overview/handed-out",
        navKey: "overview",
        admin: { element: <HandedOutPage />, access: all(P.REQUIREMENT_MANAGE) },
    },
    {
        // money set aside from sites by hand, paid back to sites that run short
        path: "pocket",
        nav: { label: "Pocket money", icon: "briefcase" },
        admin: { element: <PocketPage />, access: executionOnly(all(P.FINANCIAL_VIEW)) },
    },
    {
        path: "projects",
        nav: { label: "Projects", icon: "projects", count: "projects" },
        admin: { element: <ProjectsPage />, access: all(P.PROJECT_VIEW) },
        // site staff reach their sites from My sites
        employee: { element: <ProjectsPage />, access: designOnly(all(P.PROJECT_VIEW)) },
    },
    {
        path: "projects/:id",
        navKey: "projects",
        admin: { element: <ProjectRoute />, access: all(P.PROJECT_VIEW) },
    },
    {
        path: "clients",
        nav: { label: "Clients", icon: "briefcase", count: "clients" },
        admin: { element: <ClientsPage />, access: all(P.CLIENT_VIEW) },
    },
    {
        path: "clients/:id",
        navKey: "clients",
        admin: { element: <ClientPage />, access: all(P.CLIENT_VIEW) },
    },
    {
        // Built on logged hours, so Design only; an Execution person's profile is still reachable from their name.
        path: "people",
        nav: { label: "Employees", icon: "people", count: "people" },
        admin: { element: <PeoplePage />, access: designOnly(all(P.EMPLOYEE_VIEW)) },
    },
    {
        path: "people/:id",
        navKey: "people",
        admin: { element: <PersonProfilePage />, access: all(P.EMPLOYEE_VIEW) },
    },
    {
        path: "site-logs",
        nav: { label: "Daily logs", icon: "file" },
        admin: { element: <SiteLogsPage />, access: executionOnly(all(P.SITE_LOG_VIEW_ALL)) },
    },
    {
        // orders to suppliers, kept under Execution projects and apart from their money: each person's own, everyone's for admins
        path: "supplier-orders",
        nav: { label: "Supplier orders", icon: "list" },
        admin: { element: <SupplierOrdersPage />, access: executionOnly(any(P.SUPPLIER_ORDER_CREATE, P.SUPPLIER_ORDER_MANAGE)) },
        employee: { element: <SupplierOrdersPage />, access: executionOnly(any(P.SUPPLIER_ORDER_CREATE, P.SUPPLIER_ORDER_MANAGE)) },
    },
    {
        path: "supplier-orders/:id",
        navKey: "supplier-orders",
        admin: { element: <SupplierOrderPage />, access: executionOnly(any(P.SUPPLIER_ORDER_CREATE, P.SUPPLIER_ORDER_MANAGE)) },
        employee: { element: <SupplierOrderPage />, access: executionOnly(any(P.SUPPLIER_ORDER_CREATE, P.SUPPLIER_ORDER_MANAGE)) },
    },
    {
        path: "financials",
        nav: { label: "Financials", icon: "card" },
        admin: { element: <FinancialsRoute />, access: all(P.FINANCIAL_VIEW) },
    },
    {
        path: "my-work",
        nav: { label: "My work", icon: "clock" },
        employee: {
            element: <MyWorkRoute />,
            // site staff have their daily log instead
            access: designOnly(all(P.WORK_ENTRY_VIEW_OWN)),
        },
    },
    {
        // the requirements assigned to a Design employee, filtered by project (they were on My work)
        path: "requirements",
        nav: { label: "Requirements", icon: "checkCircle" },
        employee: { element: <AssignedRequirementsPage />, access: designOnly(all(P.REQUIREMENT_VIEW)) },
    },
    {
        path: "meetings",
        nav: { label: "Meetings", icon: "calendar" },
        // admins set meetings from their Overview's Meetings tab, super admins from the company overview's
        employee: { element: <MeetingsPage />, access: designOnly(all(P.PROJECT_VIEW)) },
    },
    {
        // the meetings the person may see, a month at a time, in either business (site staff can be invited too), with
        // what Proton keeps track of for them: everyone's, admins' and super admins' too since 16 December 2026
        path: "calendar",
        nav: { label: "Calendar", icon: "grid" },
        admin: { element: <CalendarPage />, access: all(P.PROJECT_VIEW) },
        employee: { element: <CalendarPage />, access: all(P.PROJECT_VIEW) },
    },
    {
        path: "time-off",
        nav: { label: "Time off", icon: "sun" },
        employee: { element: <TimeOffPage />, access: designOnly(all(P.TIME_OFF_REQUEST)) },
    },
    {
        // the active Execution client sites an author writes BOQ drafts for, in either business: only their own drafts show
        path: "boq-sites",
        nav: { label: "BOQs", icon: "file" },
        admin: { element: <BoqSitesPage />, access: boqAuthor },
    },
    {
        path: "boq-sites/:id",
        navKey: "boq-sites",
        admin: { element: <BoqSitePage />, access: boqAuthor },
    },
    {
        path: "activity",
        nav: { label: "Activity", icon: "activity" },
        admin: { element: <ActivityPage />, access: designOnly(all(P.ACTIVITY_VIEW)) },
        // an employee given activity:view sees it too; the feed leaves out what their other permissions don't cover
        employee: { element: <ActivityPage />, access: designOnly(all(P.ACTIVITY_VIEW)) },
    },
    {
        path: "reports",
        nav: { label: "Reports", icon: "reports" },
        admin: { element: <ReportsPage />, access: designOnly(all(P.REPORT_VIEW)) },
    },
    {
        path: "profile",
        nav: { label: "Profile", icon: "user" },
        employee: { element: <MyProfilePage />, access: signedIn },
    },
    {
        // one's own salary advances, from the menu under one's name: the same page for admins and employees
        path: "advances",
        admin: { element: <MySalaryAdvancesPage />, access: signedIn },
    },
    {
        // everyone's: the theme and Contact the developer, and each section someone may change
        path: "settings",
        nav: { label: "Settings", icon: "settings", section: "workspace" },
        admin: { element: <SettingsPage />, access: signedIn },
    },
    {
        path: "notifications",
        admin: { element: <NotificationsPage />, access: signedIn },
        employee: { element: <NotificationsPage />, access: signedIn },
    },
    {
        path: "messages",
        admin: { element: <MessagesPage />, access: signedIn },
        employee: { element: <MessagesPage />, access: signedIn },
    },
    {
        // Proton's own page: the person's saved chats, reached from the panel's "Go to chat"
        path: "assistant/:chatId?",
        admin: { element: <ProtonPage />, access: ({ p }) => p.has(P.PROTON_USE) },
        employee: { element: <ProtonPage />, access: ({ p }) => p.has(P.PROTON_USE) },
    },
    {
        // reached from the top bar's "?", the account menu and search; each person reads what fits what they may do
        path: "help",
        admin: { element: <HelpPage />, access: signedIn },
        employee: { element: <HelpPage />, access: signedIn },
    },
];

export const companyRoutes: CompanyRoute[] = [
    { path: "overview", nav: { label: "Overview", icon: "chartTile" }, element: <CompanyOverviewPage />, access: (p) => p.has(P.COMPANY_VIEW) },
    // everyone's Design hours a year at a time, and the company holidays (set from a month's view)
    { path: "calendar", nav: { label: "Calendar", icon: "calendar" }, element: <CompanyCalendarPage />, access: (p) => p.has(P.COMPANY_VIEW) },
    // the monthly report to print or keep: the company's money, so the super admins' (company:view and financial:view)
    { path: "reports", nav: { label: "Reports", icon: "reports" }, element: <CompanyReportsPage />, access: (p) => p.has(P.COMPANY_VIEW) && p.has(P.FINANCIAL_VIEW) },
    { path: "overhead", nav: { label: "Expenses", icon: "card" }, element: <CompanyExpensesPage />, access: (p) => p.hasAny(P.COMPANY_VIEW, P.OVERHEAD_MANAGE) },
    { path: "salaries", nav: { label: "Salaries", icon: "people" }, element: <SalariesPage />, access: (p) => p.has(P.SALARY_VIEW) },
    { path: "project-pay", nav: { label: "Project pay", icon: "briefcase" }, element: <ProjectPayPage />, access: (p) => p.has(P.SALARY_VIEW) },
    { path: "schedules", nav: { label: "Schedules", icon: "calendar" }, element: <SchedulesPage />, access: (p) => p.has(P.SCHEDULE_MANAGE) },
    { path: "time-off", nav: { label: "Time off", icon: "sun" }, element: <CompanyTimeOffPage />, access: (p) => p.has(P.TIME_OFF_DECIDE) },
    // the website moved to its own area: old links still land on the right page
    { path: "website", element: <MovedWebsite />, access: () => true },
    // the assistant's cost and budget: super admins only, everyone else sees just their question allowance
    { path: "proton", nav: { label: "Proton", icon: "compass", section: "workspace" }, element: <ProtonBudgetPage />, access: (p) => p.has(P.PROTON_BUDGET_MANAGE) },
    { path: "higgsfield", nav: { label: "Higgsfield", icon: "palette", section: "workspace" }, element: <HiggsfieldBudgetPage />, access: (p) => p.has(P.HIGGSFIELD_BUDGET_MANAGE) },
    // the company's own settings and each business's, for whoever reaches the company area
    { path: "settings", nav: { label: "Settings", icon: "settings", section: "workspace" }, element: <CompanySettingsPage />, access: (p) => p.has(P.COMPANY_VIEW) },
    { path: "profile", element: <CompanyProfilePage />, access: () => true },
    { path: "advances", element: <MySalaryAdvancesPage />, access: () => true },
    { path: "notifications", element: <NotificationsPage />, access: () => true },
    { path: "messages", element: <MessagesPage />, access: () => true },
    { path: "assistant/:chatId?", element: <ProtonPage />, access: (p) => p.has(P.PROTON_USE) },
    { path: "help", element: <HelpPage />, access: () => true },
];

const website = (p: Permissions) => p.hasAny(P.WEBSITE_VIEW, P.WEBSITE_MANAGE);

/**
 * The Website area: what the company's public website shows, for its own staff, super admins and anyone given a
 * website permission (the area guard checks they may enter it). Nothing here involves projects, clients or money.
 */
export const websiteRoutes: CompanyRoute[] = [
    { path: "projects", nav: { label: "Projects", icon: "projects" }, element: <WebsiteProjectsPage />, access: website },
    // the website's visitors, from Google Analytics: a permission of its own, not part of seeing the content
    { path: "analytics", nav: { label: "Analytics", icon: "chartTile" }, element: <WebsiteAnalyticsPage />, access: (p) => p.has(P.WEBSITE_ANALYTICS_VIEW) },
    { path: "services", nav: { label: "Services", icon: "briefcase" }, element: <WebsiteServicesPage />, access: website },
    { path: "locations", nav: { label: "Locations", icon: "pin" }, element: <WebsiteLocationsPage />, access: website },
    { path: "contact", nav: { label: "Contact & social", icon: "mail" }, element: <WebsiteContactPage />, access: website },
    { path: "site", nav: { label: "Site", icon: "browser" }, element: <WebsiteSitePage />, access: website },
    // the website's own staff, for whoever may see people
    { path: "staff", nav: { label: "Staff", icon: "people", section: "workspace" }, element: <WebsiteStaffPage />, access: (p) => p.has(P.EMPLOYEE_VIEW) },
    // the theme and Contact the developer
    { path: "settings", nav: { label: "Settings", icon: "settings", section: "workspace" }, element: <WebsiteSettingsPage />, access: () => true },
    { path: "profile", element: <CompanyProfilePage />, access: () => true },
    { path: "advances", element: <MySalaryAdvancesPage />, access: () => true },
    { path: "notifications", element: <NotificationsPage />, access: () => true },
    { path: "messages", element: <MessagesPage />, access: () => true },
    { path: "help", element: <HelpPage />, access: () => true },
];

const social = (p: Permissions) => p.hasAny(P.SOCIAL_VIEW, P.SOCIAL_MANAGE, P.SOCIAL_PUBLISH);

/**
 * The Social media area: the calendar of its posts, the library of pictures they are made from, the posts themselves, the company's connected Facebook Page and
 * Instagram account, and the settings for the media its posts will use. It is open to its own staff, super admins and
 * anyone given a social media permission (the area guard checks they may enter it). Nothing here involves projects or
 * clients; only the ads spend money, the company's own, and only whoever holds social_ads:manage sees them.
 */
export const socialRoutes: CompanyRoute[] = [
    // the calendar of posts, the area's home: seeing it is any of the three permissions; giving a post another time is up to what the API says each post allows
    { path: "calendar", nav: { label: "Calendar", icon: "calendar" }, element: <SocialCalendarPage />, access: social },
    // the media library: seeing it is any of the three permissions, changing it is social:manage
    { path: "library", nav: { label: "Library", icon: "grid" }, element: <SocialLibraryPage />, access: social },
    // the posts: seeing them is any of the three permissions, writing one is social:manage and sending it social:publish
    { path: "posts", nav: { label: "Posts", icon: "edit" }, element: <SocialPostsPage />, access: social },
    // one post, or a new one (the page itself says what the caller may do with it)
    { path: "posts/new", element: <SocialPostPage />, access: social },
    { path: "posts/:id", element: <SocialPostPage />, access: social },
    // the plan: campaigns of posts, seen with any of the three permissions, written with social:manage
    { path: "campaigns", nav: { label: "Campaigns", icon: "flag" }, element: <SocialCampaignsPage />, access: social },
    { path: "campaigns/:id", element: <SocialCampaignPage />, access: social },
    // how the posts and accounts do: its own permission
    { path: "analytics", nav: { label: "Analytics", icon: "chartTile" }, element: <SocialAnalyticsPage />, access: (p) => p.has(P.SOCIAL_ANALYTICS_VIEW) },
    { path: "analytics/:tab", element: <SocialAnalyticsPage />, access: (p) => p.has(P.SOCIAL_ANALYTICS_VIEW) },
    // the company's Meta ads and what they spend, and boosting: super admins only by default (it spends money)
    { path: "ads", nav: { label: "Ads", icon: "trendUp" }, element: <SocialAdsPage />, access: (p) => p.has(P.SOCIAL_ADS_MANAGE) },
    { path: "ads/:id", element: <SocialAdPage />, access: (p) => p.has(P.SOCIAL_ADS_MANAGE) },
    // who filled in the company's ad forms: people's details, super admins only by default
    { path: "leads", nav: { label: "Leads", icon: "userPlus" }, element: <SocialLeadsPage />, access: (p) => p.has(P.SOCIAL_LEADS_VIEW) },
    // who wrote through the website's contact form: people's details, its own permission (the area's staff hold it)
    { path: "enquiries", nav: { label: "Enquiries", icon: "mail" }, element: <SocialEnquiriesPage />, access: (p) => p.has(P.SOCIAL_ENQUIRIES_VIEW) },
    // the connected accounts: seeing them is any of the three permissions, checking the connection is social:publish
    { path: "accounts", nav: { label: "Accounts", icon: "megaphone" }, element: <SocialAccountsPage />, access: social },
    // the area's own staff, for whoever may see people
    { path: "staff", nav: { label: "Staff", icon: "people", section: "workspace" }, element: <SocialStaffPage />, access: (p) => p.has(P.EMPLOYEE_VIEW) },
    // the theme, media storage and Contact the developer
    { path: "settings", nav: { label: "Settings", icon: "settings", section: "workspace" }, element: <SocialSettingsPage />, access: () => true },
    // Proton's own page, for whoever may ask it: social media's staff do by default, and they have no other area to open it in
    { path: "assistant/:chatId?", element: <ProtonPage />, access: (p) => p.has(P.PROTON_USE) },
    { path: "profile", element: <CompanyProfilePage />, access: () => true },
    { path: "advances", element: <MySalaryAdvancesPage />, access: () => true },
    { path: "notifications", element: <NotificationsPage />, access: () => true },
    { path: "messages", element: <MessagesPage />, access: () => true },
    { path: "help", element: <HelpPage />, access: () => true },
];

const leadSearch = (p: Permissions) => p.has(P.LEAD_SEARCH_VIEW);

/**
 * The Lead Search area: the leads it found on the web, each with the quotes and page behind it, the searches and what
 * they cost, and the company profile and objectives every search is given. Seeing it is lead_search:view; starting a
 * search or a deeper look, deciding a lead and changing the setup is lead_search:run, which the pages check. Super admins
 * only by default, and it has no staff of its own.
 */
export const leadsRoutes: CompanyRoute[] = [
    { path: "leads", nav: { label: "Leads", icon: "target" }, element: <LeadSearchLeadsPage />, access: leadSearch },
    // one lead, with its quotes beside the fields they support
    { path: "leads/:id", element: <LeadSearchLeadPage />, access: leadSearch },
    { path: "searches", nav: { label: "Searches", icon: "search" }, element: <LeadSearchSearchesPage />, access: leadSearch },
    { path: "setup", nav: { label: "Setup", icon: "flag" }, element: <LeadSearchSetupPage />, access: leadSearch },
    { path: "profile", element: <CompanyProfilePage />, access: () => true },
    { path: "advances", element: <MySalaryAdvancesPage />, access: () => true },
    { path: "notifications", element: <NotificationsPage />, access: () => true },
    { path: "messages", element: <MessagesPage />, access: () => true },
    { path: "help", element: <HelpPage />, access: () => true },
];

const talent = (p: Permissions) => p.hasAny(P.TALENT_VIEW, P.TALENT_MANAGE);

/**
 * The Talent area: the company's job openings, written here and shown on the website's careers page, and the people
 * who apply to them or to work with the company in general. It is open to its own staff, super admins and anyone given
 * a talent permission. Seeing it is either permission; writing jobs and moving people on is talent:manage, which each
 * page takes from the API's canManage. Only a person moves someone on: nothing here ranks, rejects or emails anyone.
 */
export const talentRoutes: CompanyRoute[] = [
    // the jobs, the area's home: drafts, open ones and closed ones, with how many applied
    { path: "jobs", nav: { label: "Jobs", icon: "briefcase" }, element: <TalentJobsPage />, access: talent },
    // one job: what the careers page shows, and the people who applied to it
    { path: "jobs/:id", element: <TalentJobPage />, access: talent },
    // the people who applied: the general pool, or any job's
    { path: "applicants", nav: { label: "Applicants", icon: "userPlus" }, element: <TalentApplicantsPage />, access: talent },
    // the area's own staff, for whoever may see people
    { path: "staff", nav: { label: "Staff", icon: "people", section: "workspace" }, element: <TalentStaffPage />, access: (p) => p.has(P.EMPLOYEE_VIEW) },
    // the theme and Contact the developer
    { path: "settings", nav: { label: "Settings", icon: "settings", section: "workspace" }, element: <TalentSettingsPage />, access: () => true },
    { path: "profile", element: <CompanyProfilePage />, access: () => true },
    { path: "advances", element: <MySalaryAdvancesPage />, access: () => true },
    { path: "notifications", element: <NotificationsPage />, access: () => true },
    { path: "messages", element: <MessagesPage />, access: () => true },
    { path: "help", element: <HelpPage />, access: () => true },
];

/**
 * The page a person gets on a route: the admin page for admins; for employees their own page, or the admin
 * page where there is no employee version (it shows them what their permissions cover).
 */
export function pageFor(route: DomainRoute, p: Permissions): RoutePage | undefined {
    return p.isAdmin ? route.admin : route.employee ?? route.admin;
}

/** Whether this person may open a domain page, such as "clients/12" or "financials?tab=billing". */
export function canOpen(p: Permissions, domain: Domain, path: string): boolean {
    if (!p.canSeeDomain(domain)) return false;
    const pathname = `/${path.split("?")[0]}`;
    const route = domainRoutes.find((r) => matchPath(`/${r.path}`, pathname));
    const page = route && pageFor(route, p);
    return !!page && page.access({ p, domain });
}

export type NavItem = { key: string; path: string; label: string; icon: IconName; section?: "workspace"; count?: NavEntry["count"] };

/** The sidebar of a domain: the routes with a nav entry whose page this person may open. */
export function domainNav(p: Permissions, domain: Domain): NavItem[] {
    return domainRoutes.flatMap((route) => {
        const page = pageFor(route, p);
        if (!route.nav || !page || !page.access({ p, domain })) return [];
        const { label, icon, section, count } = route.nav;
        return [{ key: route.path, path: route.path, label: typeof label === "function" ? label(domain) : label, icon, section, count }];
    });
}

export function companyNav(p: Permissions): NavItem[] {
    return areaNav(companyRoutes, p);
}

export function websiteNav(p: Permissions): NavItem[] {
    return p.hasWebsiteArea ? areaNav(websiteRoutes, p) : [];
}

export function socialNav(p: Permissions): NavItem[] {
    return p.hasSocialArea ? areaNav(socialRoutes, p) : [];
}

export function leadsNav(p: Permissions): NavItem[] {
    return p.hasLeadsArea ? areaNav(leadsRoutes, p) : [];
}

export function talentNav(p: Permissions): NavItem[] {
    return p.hasTalentArea ? areaNav(talentRoutes, p) : [];
}

function areaNav(routes: CompanyRoute[], p: Permissions): NavItem[] {
    return routes.flatMap((route) => {
        if (!route.nav || !route.access(p)) return [];
        return [{ key: route.path, path: route.path, label: route.nav.label as string, icon: route.nav.icon, section: route.nav.section }];
    });
}
