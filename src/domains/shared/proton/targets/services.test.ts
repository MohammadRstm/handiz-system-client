import { describe, expect, it } from "vitest";
import { P } from "@/app/permissions/codes";
import { permissionsOf } from "@/app/permissions/permissions";
import { personas, withPermissions } from "@/test/personas";
import { stepOf } from "../uiCommands";

const superAdmin = permissionsOf(personas.superAdmin);
const designAdmin = permissionsOf(personas.designAdmin);
const websiteAdmin = permissionsOf(personas.websiteAdmin);
const talentAdmin = permissionsOf(personas.talentAdmin);
const websiteViewer = permissionsOf(withPermissions(personas.websiteAdmin, { revoke: [P.WEBSITE_MANAGE, P.WEBSITE_ANALYTICS_VIEW] }));
const talentViewer = permissionsOf(withPermissions(personas.talentAdmin, { revoke: [P.TALENT_MANAGE] }));
const leadsViewer = permissionsOf(withPermissions(personas.designAdmin, { grant: [P.LEAD_SEARCH_VIEW] }));
const command = (fields: Record<string, unknown>) => ({ label: "It", id: null, domain: null, ...fields });
const record = (kind: string, id: number, domain: string) => command({ type: "open_record", kind, id, domain });
const surface = (name: string, domain: string, id: number | null = null) => command({ type: "open_surface", surface: name, id, domain });
const go = (path: string) => ({ kind: "go", path, label: "It" });

describe("Proton opening the Website area's records and windows", () => {
    it("opens a service, an office and a link in their own editors for those who manage the website", () => {
        expect(stepOf(record("website_service", 3, "website"), websiteAdmin, null)).toEqual(go("/website/services?edit=3"));
        expect(stepOf(record("website_location", 4, "website"), websiteAdmin, null)).toEqual(go("/website/locations?edit=4"));
        expect(stepOf(record("website_social_link", 5, "website"), websiteAdmin, null)).toEqual(go("/website/contact?edit=5"));
    });

    it("opens only the page for someone who may view the website but not change it, and nothing outside the area", () => {
        expect(stepOf(record("website_service", 3, "website"), websiteViewer, null)).toEqual(go("/website/services"));
        expect(stepOf(record("website_service", 3, "website"), designAdmin, "design")).toBeNull();
    });

    it("opens the add forms for those who manage the website only", () => {
        expect(stepOf(surface("new_website_service", "website"), websiteAdmin, null)).toEqual(go("/website/services?add=1"));
        expect(stepOf(surface("new_website_location", "website"), websiteAdmin, null)).toEqual(go("/website/locations?add=1"));
        expect(stepOf(surface("new_website_social_link", "website"), websiteAdmin, null)).toEqual(go("/website/contact?add=1"));
        expect(stepOf(surface("new_website_service", "website"), websiteViewer, null)).toBeNull();
        expect(stepOf(surface("new_website_service", "website"), designAdmin, "design")).toBeNull();
    });
});

describe("Proton opening the Talent area's records and windows", () => {
    it("opens one job on its own page, and the job's form, the new job form and the add form for those who manage hiring", () => {
        expect(stepOf(record("talent_job", 7, "talent"), talentAdmin, null)).toEqual(go("/talent/jobs/7"));
        expect(stepOf(surface("edit_talent_job", "talent", 7), talentAdmin, null)).toEqual(go("/talent/jobs/7?edit=1"));
        expect(stepOf(surface("new_talent_job", "talent"), talentAdmin, null)).toEqual(go("/talent/jobs?new=1"));
        expect(stepOf(surface("add_talent_applicant", "talent"), talentAdmin, null)).toEqual(go("/talent/applicants?add=1"));
        expect(stepOf(surface("add_talent_applicant", "talent", 7), talentAdmin, null)).toEqual(go("/talent/applicants?add=1&job=7"));
    });

    it("opens the job to a viewer but none of the forms, and nothing to those outside the area", () => {
        expect(stepOf(record("talent_job", 7, "talent"), talentViewer, null)).toEqual(go("/talent/jobs/7"));
        expect(stepOf(surface("edit_talent_job", "talent", 7), talentViewer, null)).toBeNull();
        expect(stepOf(surface("new_talent_job", "talent"), talentViewer, null)).toBeNull();
        expect(stepOf(record("talent_job", 7, "talent"), designAdmin, "design")).toBeNull();
        expect(stepOf(surface("edit_talent_job", "talent"), talentAdmin, null)).toBeNull();
    });

    it("opens the invite form only for those who may invite", () => {
        expect(stepOf(surface("invite_talent_staff", "talent"), superAdmin, null)).toEqual(go("/talent/staff?invite=1"));
        expect(stepOf(surface("invite_talent_staff", "talent"), talentAdmin, null)).toBeNull();
    });

    it("opens one application, and its CV on its own, for Talent staff only", () => {
        expect(stepOf(record("talent_application", 11, "talent"), talentViewer, null)).toEqual(go("/talent/applicants?application=11"));
        expect(stepOf(surface("talent_cv", "talent", 11), talentViewer, null)).toEqual(go("/talent/applicants?application=11&cv=1"));
        expect(stepOf(surface("talent_cv", "talent"), talentViewer, null)).toBeNull();
        expect(stepOf(record("talent_application", 11, "talent"), designAdmin, "design")).toBeNull();
        expect(stepOf(surface("talent_cv", "talent", 11), designAdmin, "design")).toBeNull();
    });
});

describe("Proton opening Lead Search's records and windows", () => {
    it("opens a lead, a search and an objective for those who view Lead Search", () => {
        expect(stepOf(record("lead_search_lead", 9, "leads"), leadsViewer, "design")).toEqual(go("/leads/leads/9"));
        expect(stepOf(record("lead_search_run", 2, "leads"), leadsViewer, "design")).toEqual(go("/leads/searches?search=2"));
        expect(stepOf(record("lead_search_objective", 6, "leads"), leadsViewer, "design")).toEqual(go("/leads/setup?objective=6"));
        expect(stepOf(record("lead_search_lead", 9, "leads"), designAdmin, "design")).toBeNull();
    });

    it("opens an opportunity for those who see the board", () => {
        const boardViewer = permissionsOf(withPermissions(personas.designAdmin, { grant: [P.OPPORTUNITY_VIEW] }));
        expect(stepOf(record("opportunity", 7, "leads"), boardViewer, "design")).toEqual(go("/leads/opportunities/7"));
        expect(stepOf(record("opportunity", 7, "leads"), leadsViewer, "design")).toBeNull();
        expect(stepOf(record("opportunity", 7, "leads"), designAdmin, "design")).toBeNull();
    });

    it("opens the windows that could spend only for those who may run searches, and only to show them", () => {
        expect(stepOf(surface("start_lead_search", "leads"), superAdmin, null)).toEqual(go("/leads/searches?start=1"));
        expect(stepOf(surface("lead_deeper_look", "leads", 9), superAdmin, null)).toEqual(go("/leads/leads/9?deeper=1"));
        expect(stepOf(surface("edit_lead_profile", "leads"), superAdmin, null)).toEqual(go("/leads/setup?profile=edit"));
        expect(stepOf(surface("new_lead_search_objective", "leads"), superAdmin, null)).toEqual(go("/leads/setup?objective=new"));
        for (const name of ["start_lead_search", "edit_lead_profile", "new_lead_search_objective"]) {
            expect(stepOf(surface(name, "leads"), leadsViewer, "design")).toBeNull();
        }
        expect(stepOf(surface("lead_deeper_look", "leads", 9), leadsViewer, "design")).toBeNull();
        expect(stepOf(surface("lead_deeper_look", "leads"), superAdmin, null)).toBeNull();
    });
});
