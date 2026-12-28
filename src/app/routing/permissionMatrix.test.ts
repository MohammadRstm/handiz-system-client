import { describe, expect, it } from "vitest";
import type { CurrentUser } from "@/api/types";
import type { Domain } from "@/app/permissions/permissions";
import { permissionsOf } from "@/app/permissions/permissions";
import { P } from "@/app/permissions/codes";
import { personas, withPermissions, type PersonaName } from "@/test/personas";
import { companyRoutes, domainRoutes, leadsRoutes, pageFor, socialRoutes, talentRoutes, websiteRoutes } from "./routeTable";

/*
 * The whole matrix: what each kind of person gets on every route of both businesses and of the company
 * area, with the permissions the API gives their role. "open" shows the page, "home" sends them home (the
 * business isn't theirs, or no page fits them), "denied" says they lack the permission. An employee gets an
 * admin page when it has no employee version, so without its permission they are denied, not sent home.
 * A change to any route's rule shows up here, to be looked at on purpose.
 */

type Outcome = "open" | "home" | "denied";

function outcome(user: CurrentUser, domain: Domain, path: string): Outcome {
    const p = permissionsOf(user);
    if (!p.canSeeDomain(domain)) return "home";
    const route = domainRoutes.find((r) => r.path === path)!;
    const page = pageFor(route, p);
    if (!page) return "home";
    return page.access({ p, domain }) ? "open" : "denied";
}

const PATHS = [
    "overview", "projects", "projects/:id", "clients", "clients/:id", "people", "people/:id", "financials",
    "my-work", "meetings", "calendar", "activity", "reports", "profile", "settings", "notifications", "messages", "assistant/:chatId?", "help",
    "daily-log", "sites", "site-logs", "pocket", "time-off", "boq-sites", "boq-sites/:id", "advances", "log-hours", "requirements", "overview/not-logging",
    "overview/workload", "overview/handed-out",
] as const;

// one letter per path, in PATHS order: o open, h home, d denied (everyone here has Proton, so its page opens in their business)
// admins set meetings from a tab on their Overview, super admins from the company overview: no Meetings page for them
// the Calendar is everyone's in their businesses (the meetings they see and Proton's follow-ups); Home (log-hours) is a Design employee's start page
// Settings are everyone's: the theme and Contact the developer, and the sections each person may change
const MATRIX: Record<PersonaName, Record<Domain, string>> = {
    superAdmin:        { design: "oooooooohhooohooooo hhdd h dd o hh o o o", execution: "ooooodoohhoddhooooo hhoo h dd o hh d o o" },
    // admins: no Financials until a super admin hands them the money
    designAdmin:       { design: "ooooooodhhooohooooo hhdd h dd o hh o o o", execution: "hhhhhhhhhhhhhhhhhhh hhhh h hh h hh h h h" },
    executionAdmin:    { design: "hhhhhhhhhhhhhhhhhhh hhhh h hh h hh h h h", execution: "ooooododhhoddhooooo hhod h dd o hh d o o" },
    designEmployee:    { design: "doodddddoooddoooooo dddd o dd o oo d d d", execution: "hhhhhhhhhhhhhhhhhhh hhhh h hh h hh h h h" },
    // site staff: their daily log and their sites, which open from My sites, not the project list
    executionEmployee: { design: "hhhhhhhhhhhhhhhhhhh hhhh h hh h hh h h h", execution: "ddodddddddoddoooooo oodd d dd o dd d d d" },
    // the website's staff belong to no business
    websiteAdmin:      { design: "hhhhhhhhhhhhhhhhhhh hhhh h hh h hh h h h", execution: "hhhhhhhhhhhhhhhhhhh hhhh h hh h hh h h h" },
    // so do social media's
    socialAdmin:       { design: "hhhhhhhhhhhhhhhhhhh hhhh h hh h hh h h h", execution: "hhhhhhhhhhhhhhhhhhh hhhh h hh h hh h h h" },
    // and Talent's
    talentAdmin:       { design: "hhhhhhhhhhhhhhhhhhh hhhh h hh h hh h h h", execution: "hhhhhhhhhhhhhhhhhhh hhhh h hh h hh h h h" },
};

const LETTER: Record<string, Outcome> = { o: "open", h: "home", d: "denied" };

describe("the permission matrix", () => {
    for (const name of Object.keys(MATRIX) as PersonaName[]) {
        for (const domain of ["design", "execution"] as Domain[]) {
            it(`${name} in ${domain}`, () => {
                const expected = MATRIX[name][domain].replace(/\s/g, "");
                expect(expected).toHaveLength(PATHS.length);
                const got = PATHS.map((path) => outcome(personas[name], domain, path));
                expect(Object.fromEntries(PATHS.map((path, i) => [path, got[i]])))
                    .toEqual(Object.fromEntries(PATHS.map((path, i) => [path, LETTER[expected[i]]])));
            });
        }
    }

    it("opens the BOQs pages to whoever writes BOQ drafts in either business, unless they manage the pricing", () => {
        // boq:create is granted per person and doesn't open Execution: a Design employee holding it keeps to Design
        const designAuthor = withPermissions(personas.designEmployee, { grant: [P.BOQ_CREATE] });
        const executionAuthor = withPermissions(personas.executionEmployee, { grant: [P.BOQ_CREATE] });
        const admin = withPermissions(personas.designAdmin, { grant: [P.BOQ_CREATE] });
        const manager = withPermissions(personas.designAdmin, { grant: [P.BOQ_CREATE, P.PROJECT_PRICING_MANAGE] });
        for (const path of ["boq-sites", "boq-sites/:id"]) {
            expect(outcome(designAuthor, "design", path), path).toBe("open");
            expect(outcome(designAuthor, "execution", path), path).toBe("home");
            expect(outcome(executionAuthor, "execution", path), path).toBe("open");
            expect(outcome(admin, "design", path), path).toBe("open");
            // whoever manages the pricing uses the site's own page
            expect(outcome(manager, "design", path), path).toBe("denied");
        }
    });

    it("covers every route", () => {
        expect([...PATHS].sort()).toEqual(domainRoutes.map((r) => r.path).sort());
    });

    it("keeps the company area to those whose permissions reach it", () => {
        const company = (name: PersonaName) =>
            Object.fromEntries(companyRoutes.map((r) => [r.path, r.access(permissionsOf(personas[name])) ? "open" : "denied"]));
        // a domain admin has Settings in their business: the company's need the company area
        const onlyInbox = {
            overview: "denied", calendar: "denied", reports: "denied", overhead: "denied", salaries: "denied", "project-pay": "denied", schedules: "denied", "time-off": "denied", website: "open", proton: "denied", higgsfield: "denied", settings: "denied",
            profile: "open", advances: "open", notifications: "open", messages: "open", "assistant/:chatId?": "open", help: "open",
        };
        expect(company("superAdmin")).toEqual({ ...onlyInbox, overview: "open", calendar: "open", reports: "open", overhead: "open", salaries: "open", "project-pay": "open", schedules: "open", "time-off": "open", proton: "open", higgsfield: "open", settings: "open" });
        for (const name of ["designAdmin", "executionAdmin", "designEmployee", "executionEmployee"] as PersonaName[]) {
            expect(company(name), name).toEqual(onlyInbox);
        }
        // no Proton for the website's staff; social media's hold it by default
        expect(company("websiteAdmin")).toEqual({ ...onlyInbox, "assistant/:chatId?": "denied" });
        expect(company("socialAdmin")).toEqual(onlyInbox);
        // nor for Talent's
        expect(company("talentAdmin")).toEqual({ ...onlyInbox, "assistant/:chatId?": "denied" });
    });

    it("opens the website area's pages by the website's permissions, and its staff to whoever may see people", () => {
        const website = (name: PersonaName) =>
            Object.fromEntries(websiteRoutes.map((r) => [r.path, r.access(permissionsOf(personas[name])) ? "open" : "denied"]));
        const pages = { projects: "open", analytics: "open", services: "open", locations: "open", contact: "open", site: "open", settings: "open", profile: "open", advances: "open", notifications: "open", messages: "open", help: "open" };
        expect(website("superAdmin")).toEqual({ ...pages, staff: "open" });
        expect(website("websiteAdmin")).toEqual({ ...pages, staff: "denied" });
        // seeing the website's content isn't seeing its visitors
        const viewer = withPermissions(personas.designAdmin, { grant: [P.WEBSITE_VIEW] });
        expect(websiteRoutes.find((r) => r.path === "analytics")!.access(permissionsOf(viewer))).toBe(false);
        // the area guard keeps out whoever can't enter the website at all
        expect(permissionsOf(personas.designAdmin).hasWebsiteArea).toBe(false);
        expect(permissionsOf(personas.websiteAdmin).hasWebsiteArea).toBe(true);
    });

    it("opens the social media area's pages to its permissions, its staff to whoever may see people, and its settings to everyone in it", () => {
        const social = (name: PersonaName) =>
            Object.fromEntries(socialRoutes.map((r) => [r.path, r.access(permissionsOf(personas[name])) ? "open" : "denied"]));
        const pages = { calendar: "open", library: "open", posts: "open", "posts/new": "open", "posts/:id": "open", campaigns: "open", "campaigns/:id": "open", analytics: "open", "analytics/:tab": "open", enquiries: "open", accounts: "open", settings: "open", "assistant/:chatId?": "open", profile: "open", advances: "open", notifications: "open", messages: "open", help: "open" };
        // ads spend money and leads are people's details: super admins only by default
        expect(social("superAdmin")).toEqual({ ...pages, staff: "open", ads: "open", "ads/:id": "open", leads: "open" });
        // its staff ask Proton by default, so its page is theirs too
        expect(social("socialAdmin")).toEqual({ ...pages, staff: "denied", ads: "denied", "ads/:id": "denied", leads: "denied" });
        // someone given social media's permissions but not Proton has no Proton page there
        const noProton = withPermissions(personas.socialAdmin, { revoke: [P.PROTON_USE] });
        expect(socialRoutes.find((r) => r.path === "assistant/:chatId?")!.access(permissionsOf(noProton))).toBe(false);
        // any one of the three permissions opens the calendar, the library, the posts and the accounts
        for (const code of [P.SOCIAL_VIEW, P.SOCIAL_MANAGE, P.SOCIAL_PUBLISH]) {
            const holder = withPermissions(personas.designAdmin, { grant: [code] });
            expect(socialRoutes.find((r) => r.path === "calendar")!.access(permissionsOf(holder)), code).toBe(true);
            expect(socialRoutes.find((r) => r.path === "library")!.access(permissionsOf(holder)), code).toBe(true);
            expect(socialRoutes.find((r) => r.path === "accounts")!.access(permissionsOf(holder)), code).toBe(true);
            expect(socialRoutes.find((r) => r.path === "posts")!.access(permissionsOf(holder)), code).toBe(true);
            expect(socialRoutes.find((r) => r.path === "posts/:id")!.access(permissionsOf(holder)), code).toBe(true);
            expect(socialRoutes.find((r) => r.path === "campaigns")!.access(permissionsOf(holder)), code).toBe(true);
            expect(socialRoutes.find((r) => r.path === "campaigns/:id")!.access(permissionsOf(holder)), code).toBe(true);
            expect(permissionsOf(holder).hasSocialArea, code).toBe(true);
            // how the posts do needs its own permission, which none of the three gives
            expect(socialRoutes.find((r) => r.path === "analytics")!.access(permissionsOf(holder)), code).toBe(false);
        }
        // either ads permission, given by hand, opens its own pages and the area (as in the API, where both belong to social)
        const adBuyer = withPermissions(personas.designAdmin, { grant: [P.SOCIAL_ADS_MANAGE] });
        expect(socialRoutes.find((r) => r.path === "ads")!.access(permissionsOf(adBuyer))).toBe(true);
        expect(socialRoutes.find((r) => r.path === "leads")!.access(permissionsOf(adBuyer))).toBe(false);
        expect(permissionsOf(adBuyer).hasSocialArea).toBe(true);
        // the website's enquiries are people's details too: their own permission, which seeing the posts doesn't give
        const postsOnly = withPermissions(personas.socialAdmin, { revoke: [P.SOCIAL_ENQUIRIES_VIEW] });
        expect(socialRoutes.find((r) => r.path === "enquiries")!.access(permissionsOf(postsOnly))).toBe(false);
        const leadHandler = withPermissions(personas.designAdmin, { grant: [P.SOCIAL_LEADS_VIEW] });
        expect(socialRoutes.find((r) => r.path === "leads")!.access(permissionsOf(leadHandler))).toBe(true);
        expect(socialRoutes.find((r) => r.path === "ads/:id")!.access(permissionsOf(leadHandler))).toBe(false);
        expect(permissionsOf(leadHandler).hasSocialArea).toBe(true);
        // and the analytics permission alone opens that page without opening the area
        const analyst = withPermissions(personas.designAdmin, { grant: [P.SOCIAL_ANALYTICS_VIEW] });
        expect(socialRoutes.find((r) => r.path === "analytics")!.access(permissionsOf(analyst))).toBe(true);
        expect(permissionsOf(analyst).hasSocialArea).toBe(false);
        expect(socialRoutes.find((r) => r.path === "analytics")!.access(permissionsOf(personas.designAdmin))).toBe(false);
        // the area guard keeps out whoever holds none of them, and the business admins don't by default
        expect(socialRoutes.find((r) => r.path === "calendar")!.access(permissionsOf(personas.designAdmin))).toBe(false);
        expect(socialRoutes.find((r) => r.path === "library")!.access(permissionsOf(personas.designAdmin))).toBe(false);
        expect(socialRoutes.find((r) => r.path === "accounts")!.access(permissionsOf(personas.designAdmin))).toBe(false);
        expect(socialRoutes.find((r) => r.path === "posts")!.access(permissionsOf(personas.designAdmin))).toBe(false);
        expect(socialRoutes.find((r) => r.path === "campaigns")!.access(permissionsOf(personas.designAdmin))).toBe(false);
        expect(permissionsOf(personas.designAdmin).hasSocialArea).toBe(false);
        expect(permissionsOf(personas.executionAdmin).hasSocialArea).toBe(false);
        expect(permissionsOf(personas.socialAdmin).hasSocialArea).toBe(true);
        expect(permissionsOf(personas.socialAdmin).isSocialStaff).toBe(true);
        // social media's staff can look and draft, not publish
        expect(permissionsOf(personas.socialAdmin).has(P.SOCIAL_PUBLISH)).toBe(false);
        expect(permissionsOf(personas.superAdmin).has(P.SOCIAL_PUBLISH)).toBe(true);
    });

    it("opens Lead Search and the opportunity board to their own permissions only: super admins by default, anyone else given one by hand", () => {
        const leads = (name: PersonaName) =>
            Object.fromEntries(leadsRoutes.map((r) => [r.path, r.access(permissionsOf(personas[name])) ? "open" : "denied"]));
        const everyone = { profile: "open", advances: "open", notifications: "open", messages: "open", help: "open" };
        expect(leads("superAdmin")).toEqual({
            ...everyone, opportunities: "open", "opportunities/:id": "open", leads: "open", "leads/:id": "open", searches: "open", setup: "open",
        });
        for (const name of ["designAdmin", "executionAdmin", "designEmployee", "executionEmployee", "websiteAdmin", "socialAdmin"] as const) {
            expect(leads(name), name).toEqual({
                ...everyone, opportunities: "denied", "opportunities/:id": "denied", leads: "denied", "leads/:id": "denied", searches: "denied", setup: "denied",
            });
            // the area guard keeps them out of even the pages everyone in it has
            expect(permissionsOf(personas[name]).hasLeadsArea, name).toBe(false);
        }
        expect(permissionsOf(personas.superAdmin).hasLeadsArea).toBe(true);
        // any of the four, given by hand, opens the area (as in the API, where each makes "leads" visible) and only its own pages
        for (const code of [P.LEAD_SEARCH_VIEW, P.LEAD_SEARCH_RUN, P.OPPORTUNITY_VIEW, P.OPPORTUNITY_MANAGE]) {
            const holder = permissionsOf(withPermissions(personas.designAdmin, { grant: [code] }));
            expect(holder.hasLeadsArea, code).toBe(true);
            expect(leadsRoutes.find((r) => r.path === "leads")!.access(holder), code).toBe(code === P.LEAD_SEARCH_VIEW);
            expect(leadsRoutes.find((r) => r.path === "opportunities")!.access(holder), code).toBe(code === P.OPPORTUNITY_VIEW);
        }
        // run alone enters the area but reads nothing: every page reads with view, as the API's reads do
        const both = permissionsOf(withPermissions(personas.designAdmin, { grant: [P.LEAD_SEARCH_VIEW, P.LEAD_SEARCH_RUN] }));
        expect(leadsRoutes.filter((r) => r.nav).map((r) => r.access(both))).toEqual([false, true, true, true]);
    });

    it("opens the Talent area's pages to either of its permissions, and its staff to whoever may see people", () => {
        const talent = (name: PersonaName) =>
            Object.fromEntries(talentRoutes.map((r) => [r.path, r.access(permissionsOf(personas[name])) ? "open" : "denied"]));
        const pages = { jobs: "open", "jobs/:id": "open", applicants: "open", settings: "open", profile: "open", advances: "open", notifications: "open", messages: "open", help: "open" };
        expect(talent("superAdmin")).toEqual({ ...pages, staff: "open" });
        expect(talent("talentAdmin")).toEqual({ ...pages, staff: "denied" });
        // seeing the jobs is enough to enter: whether someone may change them comes from the API
        const viewer = withPermissions(personas.designAdmin, { grant: [P.TALENT_VIEW] });
        expect(talentRoutes.find((r) => r.path === "applicants")!.access(permissionsOf(viewer))).toBe(true);
        expect(permissionsOf(viewer).hasTalentArea).toBe(true);
        // the business admins don't see it by default
        expect(talentRoutes.find((r) => r.path === "jobs")!.access(permissionsOf(personas.designAdmin))).toBe(false);
        expect(permissionsOf(personas.designAdmin).hasTalentArea).toBe(false);
        expect(permissionsOf(personas.executionAdmin).hasTalentArea).toBe(false);
        expect(permissionsOf(personas.talentAdmin).isTalentStaff).toBe(true);
    });
});
