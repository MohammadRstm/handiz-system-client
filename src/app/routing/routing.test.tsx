import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { P } from "@/app/permissions/codes";
import { permissionsOf } from "@/app/permissions/permissions";
import { liveLeadSearch } from "@/domains/leads/leadSearchTestKit";
import { liveCalendar } from "@/domains/social/calendar/calendarTestKit";
import { MONEY_AND_HIRING, personas, withPermissions } from "@/test/personas";
import { renderApp } from "@/test/renderApp";
import { homePath } from "./home";
import { canOpen, companyNav, domainNav, domainRoutes, leadsNav, pageFor, socialNav, talentNav, websiteNav } from "./routeTable";

const navLabels = (user: typeof personas.designAdmin, domain: "design" | "execution") =>
    domainNav(permissionsOf(user), domain).map((item) => item.label);

describe("the route table", () => {
    it("gives every route a page for admins or employees", () => {
        for (const route of domainRoutes) {
            expect(route.admin ?? route.employee, route.path).toBeTruthy();
        }
    });

    it("builds each persona's sidebar from what they may open", () => {
        expect(navLabels(personas.designAdmin, "design"))
            .toEqual(["Overview", "Projects", "Clients", "Employees", "Calendar", "Activity", "Reports", "Settings"]);
        // Execution runs on site, not on a clock: no Employees list, Activity or Reports.
        expect(navLabels(personas.executionAdmin, "execution"))
            .toEqual(["Dashboard", "Projects", "Clients", "Daily logs", "Calendar", "Settings"]);
        // everyone has Settings: the theme and Contact the developer
        expect(navLabels(personas.designEmployee, "design")).toEqual(["Home", "Projects", "My work", "Requirements", "Meetings", "Calendar", "Time off", "Profile", "Settings"]);
        // site staff: what happens on their sites, the sites themselves, and the meetings they can see
        expect(navLabels(personas.executionEmployee, "execution")).toEqual(["Daily log", "My sites", "Calendar", "Profile", "Settings"]);
        expect(navLabels(personas.superAdmin, "execution"))
            .toEqual(["Dashboard", "Pocket money", "Projects", "Clients", "Daily logs", "Financials", "Calendar", "Settings"]);
        expect(companyNav(permissionsOf(personas.superAdmin)).map((i) => i.label))
            .toEqual(["Overview", "Calendar", "Reports", "Expenses", "Salaries", "Project pay", "Schedules", "Time off", "Proton", "Higgsfield", "Settings"]);
        expect(companyNav(permissionsOf(personas.designAdmin))).toEqual([]);
        // the website is an area of its own: its pages, and its staff for whoever may see people
        const website = (u: typeof personas.superAdmin) => websiteNav(permissionsOf(u)).map((i) => i.label);
        expect(website(personas.superAdmin)).toEqual(["Projects", "Analytics", "Services", "Locations", "Contact & social", "Site", "Staff", "Settings"]);
        expect(website(personas.websiteAdmin)).toEqual(["Projects", "Analytics", "Services", "Locations", "Contact & social", "Site", "Settings"]);
        expect(website(personas.designAdmin)).toEqual([]);
        // the visitors are a permission of their own: editing the website doesn't show them, and seeing them alone opens only them
        expect(website(withPermissions(personas.designAdmin, { grant: [P.WEBSITE_MANAGE] })))
            .toEqual(["Projects", "Services", "Locations", "Contact & social", "Site", "Staff", "Settings"]);
        expect(website(withPermissions(personas.designAdmin, { grant: [P.WEBSITE_ANALYTICS_VIEW] }))).toEqual(["Analytics", "Staff", "Settings"]);
        // social media is one too: its calendar, library, posts, plan, analytics, ads and leads (super admins only by default), the website's enquiries and accounts, and its staff for whoever may see people
        const social = (u: typeof personas.superAdmin) => socialNav(permissionsOf(u)).map((i) => i.label);
        expect(social(personas.superAdmin)).toEqual(["Calendar", "Library", "Posts", "Campaigns", "Analytics", "Ads", "Leads", "Enquiries", "Accounts", "Staff", "Settings"]);
        expect(social(personas.socialAdmin)).toEqual(["Calendar", "Library", "Posts", "Campaigns", "Analytics", "Enquiries", "Accounts", "Settings"]);
        expect(social(personas.designAdmin)).toEqual([]);
        expect(social(withPermissions(personas.designAdmin, { grant: [P.SOCIAL_VIEW] }))).toEqual(["Calendar", "Library", "Posts", "Campaigns", "Accounts", "Staff", "Settings"]);
        // Lead Search too: no staff, settings or assistant of its own, and only for its permissions (super admins by default)
        const leads = (u: typeof personas.superAdmin) => leadsNav(permissionsOf(u)).map((i) => i.label);
        expect(leads(personas.superAdmin)).toEqual(["Opportunities", "Leads", "Searches", "Setup"]);
        for (const name of ["designAdmin", "executionAdmin", "designEmployee", "executionEmployee", "websiteAdmin", "socialAdmin"] as const) {
            expect(leads(personas[name]), name).toEqual([]);
        }
        expect(leads(withPermissions(personas.designAdmin, { grant: [P.LEAD_SEARCH_VIEW] }))).toEqual(["Leads", "Searches", "Setup"]);
        expect(leads(withPermissions(personas.designAdmin, { grant: [P.OPPORTUNITY_VIEW] }))).toEqual(["Opportunities"]);
        // and Talent: the jobs and the people who applied, and its staff for whoever may see people
        const talent = (u: typeof personas.superAdmin) => talentNav(permissionsOf(u)).map((i) => i.label);
        expect(talent(personas.superAdmin)).toEqual(["Jobs", "Applicants", "Staff", "Settings"]);
        expect(talent(personas.talentAdmin)).toEqual(["Jobs", "Applicants", "Settings"]);
        expect(talent(personas.designAdmin)).toEqual([]);
    });

    it("lists the BOQs page for whoever writes BOQ drafts but doesn't manage the pricing, in their own business", () => {
        const designAuthor = withPermissions(personas.designEmployee, { grant: [P.BOQ_CREATE] });
        expect(navLabels(designAuthor, "design")).toEqual(["Home", "Projects", "My work", "Requirements", "Meetings", "Calendar", "Time off", "BOQs", "Profile", "Settings"]);
        // boq:create no longer opens Execution
        expect(permissionsOf(designAuthor).canSeeDomain("execution")).toBe(false);
        expect(navLabels(withPermissions(personas.executionEmployee, { grant: [P.BOQ_CREATE] }), "execution")).toEqual(["Daily log", "My sites", "Calendar", "BOQs", "Profile", "Settings"]);
        // without it, and for the super admin who manages the pricing from the site's page, there is none
        expect(navLabels(personas.designEmployee, "design")).not.toContain("BOQs");
        expect(navLabels(personas.executionEmployee, "execution")).not.toContain("BOQs");
        expect(navLabels(personas.superAdmin, "execution")).not.toContain("BOQs");
        expect(canOpen(permissionsOf(designAuthor), "design", "boq-sites/12")).toBe(true);
        expect(canOpen(permissionsOf(personas.designEmployee), "design", "boq-sites/12")).toBe(false);
    });

    it("follows personal grants and revokes, not the role", () => {
        // the money is the super admins' until one of them hands it to an admin
        expect(navLabels(withPermissions(personas.designAdmin, { grant: MONEY_AND_HIRING }), "design")).toContain("Financials");
        expect(navLabels(withPermissions(personas.executionAdmin, { grant: [P.FINANCIAL_VIEW] }), "execution")).toContain("Financials");
        const noMoney = withPermissions(personas.designAdmin, { revoke: [P.FINANCIAL_VIEW, P.REPORT_VIEW] });
        expect(navLabels(noMoney, "design")).not.toContain("Financials");
        expect(navLabels(noMoney, "design")).not.toContain("Overview");
        const noActivity = withPermissions(personas.designAdmin, { revoke: [P.ACTIVITY_VIEW] });
        expect(navLabels(noActivity, "design")).not.toContain("Activity");
        // an employee given activity:view gets the page, and loses it again when it is taken back
        const watcher = withPermissions(personas.designEmployee, { grant: [P.ACTIVITY_VIEW] });
        expect(navLabels(watcher, "design")).toEqual(["Home", "Projects", "My work", "Requirements", "Meetings", "Calendar", "Time off", "Activity", "Profile", "Settings"]);
        expect(navLabels(withPermissions(watcher, { revoke: [P.ACTIVITY_VIEW] }), "design")).not.toContain("Activity");
        expect(navLabels(withPermissions(personas.executionEmployee, { grant: [P.ACTIVITY_VIEW] }), "execution")).not.toContain("Activity");
    });

    it("gives an employee each admin page as soon as a permission opens it, and takes it away again", () => {
        const employee = personas.designEmployee;
        const plus = (...grant: (typeof P)[keyof typeof P][]) => navLabels(withPermissions(employee, { grant }), "design");
        expect(plus(P.REPORT_VIEW)).toEqual(["Home", "Overview", "Projects", "My work", "Requirements", "Meetings", "Calendar", "Time off", "Reports", "Profile", "Settings"]);
        expect(plus(P.CLIENT_VIEW)).toContain("Clients");
        expect(plus(P.FINANCIAL_VIEW)).toContain("Financials");
        // the Employees list, with everyone's hours once they may see them
        expect(plus(P.EMPLOYEE_VIEW)).toContain("Employees");
        expect(canOpen(permissionsOf(withPermissions(employee, { grant: [P.EMPLOYEE_VIEW] })), "design", "people/12")).toBe(true);
        // an action alone, without what shows it, opens nothing
        expect(plus(P.CLIENT_CREATE)).toEqual(navLabels(employee, "design"));
        // with everything, the admin's pages and their own
        const all = withPermissions(employee, { grant: Object.values(P) });
        expect(navLabels(all, "design")).toEqual(
            ["Home", "Overview", "Projects", "Clients", "Employees", "Financials", "My work", "Requirements", "Meetings", "Calendar", "Time off", "Activity", "Reports", "Profile", "Settings"]);
        expect(navLabels(withPermissions(all, { revoke: [P.FINANCIAL_VIEW, P.CLIENT_VIEW] }), "design")).not.toContain("Clients");
    });

    it("starts each person in the right place", () => {
        expect(homePath(permissionsOf(personas.superAdmin))).toBe("/company");
        expect(homePath(permissionsOf(personas.designAdmin))).toBe("/design/overview");
        expect(homePath(permissionsOf(personas.executionAdmin))).toBe("/execution/overview");
        expect(homePath(permissionsOf(personas.designEmployee))).toBe("/design/log-hours");
        expect(homePath(permissionsOf(personas.executionEmployee))).toBe("/execution/daily-log");
        // No report:view: the first thing they can open instead.
        expect(homePath(permissionsOf(withPermissions(personas.designAdmin, { revoke: [P.REPORT_VIEW] })))).toBe("/design/projects");
        // A grant that opens the other domain brings the launcher.
        const both = withPermissions(personas.designAdmin, { grant: [P.PROJECT_PRICING_MANAGE], visibleDomains: ["design", "execution"] });
        expect(homePath(permissionsOf(both))).toBe("/company");
        // the website's staff go straight to it; a Design admin given the website gets the launcher
        expect(homePath(permissionsOf(personas.websiteAdmin))).toBe("/website/projects");
        expect(homePath(permissionsOf(withPermissions(personas.designAdmin, { grant: [P.WEBSITE_VIEW] })))).toBe("/company");
        // so do social media's, and a Design admin given it gets the launcher
        expect(homePath(permissionsOf(personas.socialAdmin))).toBe("/social/calendar");
        expect(homePath(permissionsOf(withPermissions(personas.designAdmin, { grant: [P.SOCIAL_VIEW] })))).toBe("/company");
        // a Design admin given Lead Search gets the launcher as well
        expect(homePath(permissionsOf(withPermissions(personas.designAdmin, { grant: [P.LEAD_SEARCH_VIEW] })))).toBe("/company");
        // and Talent's
        expect(homePath(permissionsOf(personas.talentAdmin))).toBe("/talent/jobs");
        expect(homePath(permissionsOf(withPermissions(personas.designAdmin, { grant: [P.TALENT_VIEW] })))).toBe("/company");
    });

    it("says which pages a person may open, from a path", () => {
        const admin = permissionsOf(personas.designAdmin);
        const employee = permissionsOf(personas.designEmployee);
        expect(canOpen(admin, "design", "clients/4")).toBe(true);
        expect(canOpen(admin, "design", "financials?tab=billing")).toBe(false);
        expect(canOpen(permissionsOf(withPermissions(personas.designAdmin, { grant: [P.FINANCIAL_VIEW] })), "design", "financials?tab=billing")).toBe(true);
        expect(canOpen(employee, "design", "clients/4")).toBe(false);
        expect(canOpen(employee, "design", "projects/1")).toBe(true);
        // Another domain's pages, even with the right permissions.
        expect(canOpen(admin, "execution", "projects/1")).toBe(false);
        expect(canOpen(admin, "design", "no-such-page")).toBe(false);
    });

    it("gives everyone the same projects page, its parts by permission, but site staff their own sites", () => {
        const projects = domainRoutes.find((r) => r.path === "projects")!;
        expect(pageFor(projects, permissionsOf(personas.designAdmin))).toBe(projects.admin);
        // the same page; the employee entry only keeps site staff out
        expect(pageFor(projects, permissionsOf(personas.designEmployee))).toBe(projects.employee);
        expect(canOpen(permissionsOf(personas.designEmployee), "design", "projects")).toBe(true);
        expect(canOpen(permissionsOf(personas.executionEmployee), "execution", "projects")).toBe(false);
        // a page that is only someone's own still goes by workspace
        const myWork = domainRoutes.find((r) => r.path === "my-work")!;
        expect(pageFor(myWork, permissionsOf(personas.designEmployee))).toBe(myWork.employee);
        expect(pageFor(myWork, permissionsOf(personas.designAdmin))).toBeUndefined();
    });
});

describe("the guards", () => {
    it("sends a signed-out visitor to sign in", async () => {
        renderApp("/design/projects", null);
        expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
        expect(window.location.pathname).toBe("/login");
    });

    it("says an employee has no access to an admin page their permissions don't open", async () => {
        renderApp("/design/financials", personas.designEmployee);
        expect(await screen.findByText("You don't have access to this page")).toBeInTheDocument();
    });

    it("keeps people out of a domain they can't see", async () => {
        renderApp("/execution/projects", personas.designAdmin);
        await waitFor(() => expect(window.location.pathname).toBe("/design/overview"));
    });

    it("says so when a permission is missing", async () => {
        // a plain admin holds no financial:view
        renderApp("/design/financials", personas.designAdmin);
        expect(await screen.findByText("You don't have access to this page")).toBeInTheDocument();
    });

    it("asks for a new password before anything else", async () => {
        renderApp("/design/projects", { ...personas.superAdmin, mustChangePassword: true });
        expect(await screen.findByRole("heading", { name: "Choose your own password" })).toBeInTheDocument();
    });

    it("shows the sidebar each persona may use", async () => {
        renderApp("/design/projects", personas.designEmployee);
        const nav = await screen.findByRole("navigation");
        expect(within(nav).getByText("My work")).toBeInTheDocument();
        // employees never see their own pay
        expect(within(nav).queryByText("My pay")).not.toBeInTheDocument();
        expect(within(nav).queryByText("Financials")).not.toBeInTheDocument();
        // their start page is called Home in the list; the launcher's Home below it is for whoever has several areas
        expect(within(nav).getByRole("button", { name: "Home" })).toBeInTheDocument();
        expect(screen.getAllByRole("button", { name: "Home" }).filter((b) => !nav.contains(b))).toEqual([]);
    });

    it("keeps Home at the bottom of the sidebar for whoever has several areas, and it opens the start screen", async () => {
        renderApp("/design/projects", personas.superAdmin);
        const home = await screen.findByRole("button", { name: "Home" });
        // outside the list of pages, so it stays put however long the list grows
        expect(within(screen.getByRole("navigation")).queryByRole("button", { name: "Home" })).not.toBeInTheDocument();
        expect(home).toHaveClass("btn-primary");
        await userEvent.click(home);
        expect(await screen.findByRole("heading", { level: 1, name: /^Good (morning|afternoon|evening), Rana$/ })).toBeInTheDocument();
    });

    it("lands a super admin on the launcher", async () => {
        renderApp("/", personas.superAdmin);
        expect(await screen.findByRole("heading", { level: 1, name: /^Good (morning|afternoon|evening), Rana$/ })).toBeInTheDocument();
        expect(within(screen.getByRole("region", { name: "Domains" })).getByText("Company overview")).toBeInTheDocument();
    });
    it("shows super admins the services, and the website's card opens the website", async () => {
        renderApp("/", personas.superAdmin);
        expect(await screen.findByRole("heading", { name: "Services" })).toBeInTheDocument();
        await userEvent.click(within(screen.getByRole("region", { name: "Services" })).getByText("Website").closest("button") as HTMLElement);
        expect(await screen.findByRole("heading", { name: "Projects" })).toBeInTheDocument();
        expect(window.location.pathname).toBe("/website/projects");
    });

    it("opens social media from its card for a super admin", async () => {
        renderApp("/", personas.superAdmin, ...liveCalendar().handlers);
        const tile = within(await screen.findByRole("region", { name: "Services" })).getByText("Social media").closest("button") as HTMLElement;
        expect(tile).toBeInTheDocument();
        expect(within(tile).queryByText("Coming soon")).not.toBeInTheDocument();
        await userEvent.click(tile);
        expect(await screen.findByRole("heading", { name: "Calendar" })).toBeInTheDocument();
        expect(window.location.pathname).toBe("/social/calendar");
    });

    it("opens Lead Search from its card for a super admin, on the opportunity board", async () => {
        renderApp("/", personas.superAdmin, ...liveLeadSearch().handlers);
        const tile = within(await screen.findByRole("region", { name: "Services" })).getByText("Lead Search").closest("button") as HTMLElement;
        await userEvent.click(tile);
        expect(await screen.findByRole("heading", { name: "Opportunities" })).toBeInTheDocument();
        expect(window.location.pathname).toBe("/leads/opportunities");
    });

    it("lands social media's staff on social media, with nothing else in reach", async () => {
        renderApp("/", personas.socialAdmin, ...liveCalendar().handlers);
        expect(await screen.findByRole("heading", { name: "Calendar" })).toBeInTheDocument();
        expect(window.location.pathname).toBe("/social/calendar");
        expect(screen.queryByRole("button", { name: "Home" })).not.toBeInTheDocument();
    });

    it("gives a Design admin granted the website their business and the Website card, without social media", async () => {
        renderApp("/", withPermissions(personas.designAdmin, { grant: [P.WEBSITE_MANAGE] }));
        expect(await screen.findByRole("heading", { name: "Services" })).toBeInTheDocument();
        expect(within(screen.getByRole("region", { name: "Domains" })).getByText("Design").closest("button")).toBeInTheDocument();
        expect(within(screen.getByRole("region", { name: "Services" })).getByText("Website").closest("button")).toBeInTheDocument();
        expect(screen.queryByText("Execution")).not.toBeInTheDocument();
        expect(screen.queryByText("Social media")).not.toBeInTheDocument();
        expect(screen.queryByText("Company overview")).not.toBeInTheDocument();
    });

    it("lands the website's staff on the website, with nothing else in reach", async () => {
        renderApp("/", personas.websiteAdmin);
        expect(await screen.findByRole("heading", { name: "Projects" })).toBeInTheDocument();
        expect(window.location.pathname).toBe("/website/projects");
        const nav = screen.getByRole("navigation");
        expect(within(nav).getByText("Contact & social")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Home" })).not.toBeInTheDocument();
        expect(within(nav).queryByText("Staff")).not.toBeInTheDocument();
    });

    it("keeps people without the website out of it", async () => {
        renderApp("/website/projects", personas.designAdmin);
        await waitFor(() => expect(window.location.pathname).toBe("/design/overview"));
    });

    it("opens an old /company/website link on the website's own page", async () => {
        renderApp("/company/website?tab=services", personas.superAdmin);
        await waitFor(() => expect(window.location.pathname).toBe("/website/services"));
    });

    it("gives the launcher a way into the company pages someone was granted without the overview", async () => {
        // a design admin given salary:view alone
        renderApp("/", withPermissions(personas.designAdmin, { grant: [P.SALARY_VIEW] }));
        expect(await screen.findByRole("heading", { level: 1, name: /^Good (morning|afternoon|evening), Nadia$/ })).toBeInTheDocument();
        expect(screen.queryByText("Company overview")).not.toBeInTheDocument();
        const tile = within(screen.getByRole("region", { name: "Domains" })).getByText("Company").closest("button") as HTMLElement;
        expect(within(tile).getByText(/Salaries/)).toBeInTheDocument();
    });
});
