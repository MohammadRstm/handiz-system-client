import { P } from "@/app/permissions/codes";
import { inService, type AreaTargets, type RecordAsk } from "./kit";

/**
 * The Website, Talent and Lead Search areas' windows and records. Opening only shows: a form opens empty or on its
 * record, and a window that would start a search or spend money shows its estimate first (its own Start button does it).
 * Each target is behind the permission its page checks before it shows the window or button.
 */

/** A row of the website's content, opened in its own editor for those who manage the website, and on its page for those who only view it. */
const websiteRow = (a: RecordAsk, page: "services" | "locations" | "contact") =>
    inService(a.p, "website", a.p.has(P.WEBSITE_MANAGE) ? `${page}?edit=${a.id}` : page);

export const SERVICES_TARGETS = {
    surfaces: {
        new_website_service: (a) => inService(a.p, "website", "services?add=1", a.p.has(P.WEBSITE_MANAGE)),
        new_website_location: (a) => inService(a.p, "website", "locations?add=1", a.p.has(P.WEBSITE_MANAGE)),
        new_website_social_link: (a) => inService(a.p, "website", "contact?add=1", a.p.has(P.WEBSITE_MANAGE)),
        new_talent_job: (a) => inService(a.p, "talent", "jobs?new=1", a.p.has(P.TALENT_MANAGE)),
        edit_talent_job: (a) => (a.id != null ? inService(a.p, "talent", `jobs/${a.id}?edit=1`, a.p.has(P.TALENT_MANAGE)) : null),
        // with a job id the person is added to that job, without one to the general pool
        // the application's CV on its own, as its window shows it; nothing is downloaded by opening it
        talent_cv: (a) => (a.id != null ? inService(a.p, "talent", `applicants?application=${a.id}&cv=1`, a.p.hasAny(P.TALENT_VIEW, P.TALENT_MANAGE)) : null),
        add_talent_applicant: (a) => inService(a.p, "talent", `applicants?add=1${a.id != null ? `&job=${a.id}` : ""}`, a.p.has(P.TALENT_MANAGE)),
        invite_talent_staff: (a) => inService(a.p, "talent", "staff?invite=1", a.p.hasAny(P.EMPLOYEE_INVITE, P.EMPLOYEE_INVITE_SUPER_ADMIN)),
        start_lead_search: (a) => inService(a.p, "leads", "searches?start=1", a.p.has(P.LEAD_SEARCH_RUN)),
        lead_deeper_look: (a) => (a.id != null ? inService(a.p, "leads", `leads/${a.id}?deeper=1`, a.p.has(P.LEAD_SEARCH_RUN)) : null),
        edit_lead_profile: (a) => inService(a.p, "leads", "setup?profile=edit", a.p.has(P.LEAD_SEARCH_RUN)),
        new_lead_search_objective: (a) => inService(a.p, "leads", "setup?objective=new", a.p.has(P.LEAD_SEARCH_RUN)),
    },
    records: {
        website_service: (a) => websiteRow(a, "services"),
        website_location: (a) => websiteRow(a, "locations"),
        website_social_link: (a) => websiteRow(a, "contact"),
        talent_application: (a) => inService(a.p, "talent", `applicants?application=${a.id}`, a.p.hasAny(P.TALENT_VIEW, P.TALENT_MANAGE)),
        talent_job: (a) => inService(a.p, "talent", `jobs/${a.id}`),
        lead_search_lead: (a) => inService(a.p, "leads", `leads/${a.id}`),
        opportunity: (a) => inService(a.p, "leads", `opportunities/${a.id}`),
        lead_search_run: (a) => inService(a.p, "leads", `searches?search=${a.id}`),
        lead_search_objective: (a) => inService(a.p, "leads", `setup?objective=${a.id}`),
    },
} satisfies AreaTargets;
