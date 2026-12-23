import { describe, expect, it } from "vitest";
import { permissionsOf } from "@/app/permissions/permissions";
import { P } from "@/app/permissions/codes";
import { personas, withPermissions } from "@/test/personas";
import { stepOf } from "../uiCommands";

const superAdmin = permissionsOf(personas.superAdmin);
const socialAdmin = permissionsOf(personas.socialAdmin);
const designAdmin = permissionsOf(personas.designAdmin);
// a social media admin who may also run ads, publish and see Design
const wide = permissionsOf(withPermissions(personas.socialAdmin, { grant: [P.SOCIAL_ADS_MANAGE, P.SOCIAL_PUBLISH, P.SOCIAL_LEADS_VIEW], visibleDomains: ["social", "design"] }));
const command = (fields: Record<string, unknown>) => ({ label: "It", id: null, domain: "social", ...fields });
const record = (kind: string, who = superAdmin, id = 7) => stepOf(command({ type: "open_record", kind, id }), who, null);
const surface = (name: string, who = superAdmin, fields: Record<string, unknown> = {}) => stepOf(command({ type: "open_surface", surface: name, ...fields }), who, null);
const go = (path: string) => ({ kind: "go", path, label: "It" });

describe("Proton opening the Social media area's records", () => {
    it("opens a lead, an enquiry and a library item in their page's own window", () => {
        expect(record("social_lead")).toEqual(go("/social/leads?lead=7"));
        expect(record("social_enquiry")).toEqual(go("/social/enquiries?enquiry=7"));
        expect(record("social_library_item")).toEqual(go("/social/library?item=7"));
    });

    it("keeps each behind its page's own permission", () => {
        // leads are for social_leads:view, which the area's staff don't hold; enquiries and the library they do
        expect(record("social_lead", socialAdmin)).toBeNull();
        expect(record("social_lead", wide)).toEqual(go("/social/leads?lead=7"));
        expect(record("social_enquiry", socialAdmin)).toEqual(go("/social/enquiries?enquiry=7"));
        expect(record("social_library_item", socialAdmin)).toEqual(go("/social/library?item=7"));
        for (const kind of ["social_lead", "social_enquiry", "social_library_item"]) expect(record(kind, designAdmin)).toBeNull();
    });
});

describe("Proton opening the Social media area's windows", () => {
    it("opens each on the page that shows it, with the flag that page reads", () => {
        expect(surface("new_social_campaign")).toEqual(go("/social/campaigns?new=1"));
        expect(surface("edit_social_campaign", superAdmin, { id: 4 })).toEqual(go("/social/campaigns/4?edit=1"));
        expect(surface("plan_social_posts")).toEqual(go("/social/calendar?plan=1"));
        expect(surface("boost_social_post", superAdmin, { id: 9 })).toEqual(go("/social/posts/9?boost=1"));
        expect(surface("social_ad_caps")).toEqual(go("/social/ads?caps=1"));
        expect(surface("social_consent_letter")).toEqual(go("/social/campaigns?letter=1"));
        expect(surface("bring_website_pictures")).toEqual(go("/social/library?website=1"));
        expect(surface("add_project_pictures")).toEqual(go("/social/library?project=1"));
        expect(surface("make_social_media", superAdmin, { id: 5 })).toEqual(go("/social/library?item=5&make=1"));
        expect(surface("invite_social_staff")).toEqual(go("/social/staff?invite=1"));
    });

    it("opens a campaign's tagged links on the campaign, and the bio's on the accounts page", () => {
        expect(surface("social_tagged_links", socialAdmin, { id: 4 })).toEqual(go("/social/campaigns/4?links=1"));
        expect(surface("social_tagged_links", socialAdmin)).toEqual(go("/social/accounts?links=1"));
    });

    it("needs the record a window is for", () => {
        expect(surface("edit_social_campaign")).toBeNull();
        expect(surface("boost_social_post")).toBeNull();
        expect(surface("make_social_media")).toBeNull();
    });

    it("gives the area's staff only the windows they hold the button for", () => {
        // a social media admin writes and manages, but doesn't publish, run ads, invite or see Design
        expect(surface("new_social_campaign", socialAdmin)).toEqual(go("/social/campaigns?new=1"));
        expect(surface("edit_social_campaign", socialAdmin, { id: 4 })).toEqual(go("/social/campaigns/4?edit=1"));
        expect(surface("bring_website_pictures", socialAdmin)).toEqual(go("/social/library?website=1"));
        expect(surface("make_social_media", socialAdmin, { id: 5 })).toEqual(go("/social/library?item=5&make=1"));
        expect(surface("plan_social_posts", socialAdmin)).toBeNull();
        expect(surface("boost_social_post", socialAdmin, { id: 9 })).toBeNull();
        expect(surface("social_ad_caps", socialAdmin)).toBeNull();
        expect(surface("add_project_pictures", socialAdmin)).toBeNull();
        expect(surface("invite_social_staff", socialAdmin)).toBeNull();
    });

    it("opens the ad windows for whoever runs the ads, and project pictures for whoever also sees Design", () => {
        expect(surface("boost_social_post", wide, { id: 9 })).toEqual(go("/social/posts/9?boost=1"));
        expect(surface("social_ad_caps", wide)).toEqual(go("/social/ads?caps=1"));
        expect(surface("add_project_pictures", wide)).toEqual(go("/social/library?project=1"));
    });

    it("never opens in the Social media area for someone who can't enter it", () => {
        for (const name of ["new_social_campaign", "plan_social_posts", "social_ad_caps", "social_consent_letter", "bring_website_pictures", "add_project_pictures", "invite_social_staff"]) {
            expect(surface(name, designAdmin)).toBeNull();
        }
        expect(surface("edit_social_campaign", designAdmin, { id: 4 })).toBeNull();
        expect(surface("social_tagged_links", designAdmin, { id: 4 })).toBeNull();
    });
});
