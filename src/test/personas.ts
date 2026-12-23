import type { CurrentUser } from "@/api/types";
import { P, type PermissionCode } from "@/app/permissions/codes";

/*
 * The six kinds of people, with exactly the permissions the API gives each role by default
 * (PermissionCatalog + EffectivePermissions.RoleDefaults). Tests render pages as each of them.
 */

const ALL = Object.values(P) as PermissionCode[];

/** Company-layer codes: super admins only, unless granted. */
const COMPANY_ONLY: PermissionCode[] = [
    P.COMPANY_VIEW, P.OVERHEAD_MANAGE, P.SALARY_VIEW, P.COMPANY_SETTINGS_MANAGE, P.WORKING_TIME_MANAGE,
    P.SCHEDULE_MANAGE, P.HOURS_EXCUSE, P.TIME_OFF_DECIDE, P.SALARY_ADVANCE_MANAGE, P.EMPLOYEE_INVITE_SUPER_ADMIN, P.PERMISSION_MANAGE, P.EXCHANGE_RATE_MANAGE,
    P.OVERHEAD_CATEGORY_MANAGE, P.SESSION_MANAGE, P.EMPLOYEE_CHANGE_EMAIL, P.PROTON_BUDGET_MANAGE, P.HIGGSFIELD_BUDGET_MANAGE,
];
/** The website's own: its staff hold them, and anyone else only when granted (which opens the Website area). */
const WEBSITE: PermissionCode[] = [P.WEBSITE_VIEW, P.WEBSITE_MANAGE, P.WEBSITE_ANALYTICS_VIEW];
/** Social media's own: its staff hold the first two, and anyone else only when granted (which opens the Social media area). */
const SOCIAL: PermissionCode[] = [P.SOCIAL_VIEW, P.SOCIAL_MANAGE, P.SOCIAL_PUBLISH];
/** Seeing how social media does, and the website's enquiries: its staff hold them, but they open no area on their own (only the three above do). */
const SOCIAL_ANALYTICS: PermissionCode[] = [P.SOCIAL_ANALYTICS_VIEW, P.SOCIAL_ENQUIRIES_VIEW];
/** Ads spend the company's money and leads are people's details: super admins only. Either opens the Social media area when granted. */
const SOCIAL_ADS: PermissionCode[] = [P.SOCIAL_ADS_MANAGE, P.SOCIAL_LEADS_VIEW];
/** Lead Search pays outside providers: super admins only. Either opens the Lead Search area when granted. */
const LEAD_SEARCH: PermissionCode[] = [P.LEAD_SEARCH_VIEW, P.LEAD_SEARCH_RUN];
/** Hiring's own: its staff hold both, and anyone else only when granted (which opens the Talent area). */
const TALENT: PermissionCode[] = [P.TALENT_VIEW, P.TALENT_MANAGE];
const EXECUTION_ONLY: PermissionCode[] = [
    P.PROJECT_PRICING_MANAGE, P.MATERIAL_CREATE, P.MATERIAL_MANAGE,
    P.LABOUR_REPORT_CREATE, P.LABOUR_REPORT_MANAGE, P.SITE_LOG_CREATE, P.SITE_LOG_VIEW_ALL,
    P.SUPPLIER_ORDER_CREATE, P.SUPPLIER_ORDER_MANAGE,
];
/** Money, hiring, writing to everyone in Announcements and making chat groups: super admins only, unless granted. */
const SUPER_ADMIN_ONLY: PermissionCode[] = [
    P.FINANCIAL_VIEW, P.FINANCIAL_WRITE, P.INVOICE_CREATE, P.INVOICE_SEND, P.INVOICE_VOID, P.PAYMENT_RECORD, P.PAYMENT_VOID,
    P.BILLING_SETTINGS_MANAGE, P.EXPENSE_MANAGE, P.PROJECT_PRICING_MANAGE, P.BOQ_CREATE,
    P.EMPLOYEE_INVITE, P.EMPLOYEE_PAY_MANAGE, P.MESSAGE_ANNOUNCE, P.MESSAGE_MANAGE_GROUPS, P.PROJECT_DELETE, P.BOA_MANAGE,
    // Proton keeps a memory file for the people who run the company first
    P.PROTON_MEMORY_USE,
];
const DESIGN_ONLY: PermissionCode[] = [
    P.FINANCIAL_WRITE, P.WORK_ENTRY_CREATE, P.WORK_ENTRY_VIEW_OWN, P.TIME_OFF_REQUEST, P.WORK_ENTRY_VIEW_ALL, P.WORK_ENTRY_COMMENT, P.CLIENT_ACCESS_MANAGE, P.CLIENT_PORTAL_MANAGE, P.PROJECT_FILES_MANAGE, P.BOA_MANAGE,
];
/** Choosing the client's files and publishing them: super admins only, unless granted. Admins manage the project's files. */
const CLIENT_PORTAL: PermissionCode[] = [P.CLIENT_PORTAL_MANAGE];
/** Logging one's own hours, and asking for time off from them: employees only. Admins and super admins are paid a fixed salary and log no hours. */
const OWN_WORK: PermissionCode[] = [P.WORK_ENTRY_CREATE, P.WORK_ENTRY_VIEW_OWN, P.TIME_OFF_REQUEST];

const without = (codes: PermissionCode[], ...remove: PermissionCode[][]) => codes.filter((c) => !remove.flat().includes(c));

export type PersonaName = "superAdmin" | "designAdmin" | "executionAdmin" | "designEmployee" | "executionEmployee" | "websiteAdmin" | "socialAdmin" | "talentAdmin";

function user(id: number, first: string, role: string, domain: string | null, permissions: PermissionCode[], position: string | null): CurrentUser {
    return {
        id,
        email: `${first.toLowerCase()}@hourline.test`,
        firstName: first,
        lastName: "Test",
        role,
        domain,
        team: null,
        position,
        phone: null,
        joinedOn: "2025-09-01",
        photoFileId: null,
        mustChangePassword: false,
        permissions: [...permissions].sort(),
        isJoker: false,
        visibleDomains: domain ? [domain] : ["design", "execution", "website", "social", "leads", "talent"],
        protonReplySuggestions: true,
        protonSpeaksFirst: true,
    };
}

export const personas: Record<PersonaName, CurrentUser> = {
    superAdmin: user(1, "Rana", "super_admin", null, without(ALL, OWN_WORK), "Managing director"),
    designAdmin: user(2, "Nadia", "admin", "design", without(ALL, COMPANY_ONLY, SUPER_ADMIN_ONLY, EXECUTION_ONLY, OWN_WORK, CLIENT_PORTAL, WEBSITE, SOCIAL, SOCIAL_ANALYTICS, SOCIAL_ADS, LEAD_SEARCH, TALENT), "Design director"),
    executionAdmin: user(3, "Karim", "admin", "execution", without(ALL, COMPANY_ONLY, SUPER_ADMIN_ONLY, DESIGN_ONLY, WEBSITE, SOCIAL, SOCIAL_ANALYTICS, SOCIAL_ADS, LEAD_SEARCH, TALENT), "Operations manager"),
    designEmployee: user(4, "Sarah", "employee", "design",
        [P.PROJECT_VIEW, P.REQUIREMENT_VIEW, P.REQUIREMENT_COMPLETE_OWN, P.MEETING_CREATE, P.WORK_ENTRY_CREATE, P.WORK_ENTRY_VIEW_OWN, P.TIME_OFF_REQUEST, P.PROTON_USE], "Interior designer"),
    executionEmployee: user(5, "Tarek", "employee", "execution",
        [P.PROJECT_VIEW, P.REQUIREMENT_VIEW, P.REQUIREMENT_COMPLETE_OWN, P.MEETING_CREATE, P.LABOUR_REPORT_CREATE, P.SITE_LOG_CREATE, P.SUPPLIER_ORDER_CREATE, P.PROTON_USE], "Site engineer"),
    // the website's staff: admins with the website's permissions and nothing else
    websiteAdmin: user(6, "Lea", "admin", "website", WEBSITE, "Web editor"),
    // social media's staff: admins who view, draft and see how their posts do, but cannot publish or change the settings unless it is given them.
    // They ask Proton too (the one permission outside their area they hold by default); the website's staff don't
    socialAdmin: user(7, "Maya", "admin", "social", [P.SOCIAL_VIEW, P.SOCIAL_MANAGE, P.SOCIAL_ANALYTICS_VIEW, P.SOCIAL_ENQUIRIES_VIEW, P.PROTON_USE], "Social media manager"),
    // hiring's staff: admins with talent's permissions and nothing else (no Proton by default)
    talentAdmin: user(8, "Rami", "admin", "talent", TALENT, "Recruiter"),
};

/** What a super admin may hand an admin back by hand: seeing money and handling it. */
export const MONEY_AND_HIRING = SUPER_ADMIN_ONLY;

/** A persona with some permissions granted or revoked, as a personal override would. A website, social media, lead search or talent permission opens that area, as in the API. */
export function withPermissions(base: CurrentUser, change: { grant?: PermissionCode[]; revoke?: PermissionCode[]; visibleDomains?: string[] }): CurrentUser {
    const held = new Set(base.permissions);
    change.grant?.forEach((c) => held.add(c));
    change.revoke?.forEach((c) => held.delete(c));
    const website = WEBSITE.some((c) => held.has(c)) && !base.visibleDomains.includes("website") ? ["website"] : [];
    const social = [...SOCIAL, ...SOCIAL_ADS].some((c) => held.has(c)) && !base.visibleDomains.includes("social") ? ["social"] : [];
    const leads = LEAD_SEARCH.some((c) => held.has(c)) && !base.visibleDomains.includes("leads") ? ["leads"] : [];
    const talent = TALENT.some((c) => held.has(c)) && !base.visibleDomains.includes("talent") ? ["talent"] : [];
    return {
        ...base,
        permissions: [...held].sort(),
        isJoker: true,
        visibleDomains: change.visibleDomains ?? [...base.visibleDomains, ...website, ...social, ...leads, ...talent],
    };
}
