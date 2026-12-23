import { P } from "@/app/permissions/codes";
import { inService, type AreaTargets, type Ask } from "./kit";

/** A window of the Social media area: on the page that shows it, behind that page's own access and the window's own permission. */
const onPage = (a: Ask, path: string, allowed: boolean) => inService(a.p, "social", path, allowed);

/** The Social media area's windows and records: a post, a campaign, an ad, a lead, an enquiry, a library item. */
export const SOCIAL_TARGETS = {
    surfaces: {
        // each opens the window its button does (a flag its page reads), for whoever has that button: opening saves or spends nothing
        new_social_campaign: (a) => onPage(a, "campaigns?new=1", a.p.has(P.SOCIAL_MANAGE)),
        edit_social_campaign: (a) => (a.id != null ? onPage(a, `campaigns/${a.id}?edit=1`, a.p.has(P.SOCIAL_MANAGE)) : null),
        // Plan with Proton is on the Calendar for those who publish, manage and use Proton
        plan_social_posts: (a) => onPage(a, "calendar?plan=1", a.p.hasAll(P.SOCIAL_PUBLISH, P.SOCIAL_MANAGE, P.PROTON_USE)),
        // a published post's Boost button is for those who run the ads
        boost_social_post: (a) => (a.id != null ? onPage(a, `posts/${a.id}?boost=1`, a.p.has(P.SOCIAL_ADS_MANAGE)) : null),
        social_ad_caps: (a) => onPage(a, "ads?caps=1", a.p.has(P.SOCIAL_ADS_MANAGE)),
        // one campaign's links to the website, or the bio's when no campaign is named
        social_tagged_links: (a) => (a.id != null ? onPage(a, `campaigns/${a.id}?links=1`, true) : onPage(a, "accounts?links=1", true)),
        social_consent_letter: (a) => onPage(a, "campaigns?letter=1", a.p.has(P.SOCIAL_MANAGE)),
        bring_website_pictures: (a) => onPage(a, "library?website=1", a.p.has(P.SOCIAL_MANAGE)),
        // a project's pictures are Design's to open: staff who don't see Design have no such button
        add_project_pictures: (a) => onPage(a, "library?project=1", a.p.has(P.SOCIAL_MANAGE) && a.p.canSeeDomain("design")),
        // Higgsfield makes from one library picture, whose own window has the button
        make_social_media: (a) => (a.id != null ? onPage(a, `library?item=${a.id}&make=1`, a.p.has(P.SOCIAL_MANAGE)) : null),
        // the staff page's Add staff button is for those who invite
        invite_social_staff: (a) => onPage(a, "staff?invite=1", a.p.hasAny(P.EMPLOYEE_INVITE, P.EMPLOYEE_INVITE_SUPER_ADMIN)),
    },
    records: {
        // one post, campaign or ad has its own page, behind the area's own access
        social_post: (a) => inService(a.p, "social", `posts/${a.id}`),
        social_campaign: (a) => inService(a.p, "social", `campaigns/${a.id}`),
        social_ad: (a) => inService(a.p, "social", `ads/${a.id}`),
        // a lead, an enquiry and a library item open in their page's own window, named in the address
        social_lead: (a) => inService(a.p, "social", `leads?lead=${a.id}`),
        social_enquiry: (a) => inService(a.p, "social", `enquiries?enquiry=${a.id}`),
        social_library_item: (a) => inService(a.p, "social", `library?item=${a.id}`),
    },
} satisfies AreaTargets;
