import type { CurrentUser } from "@/api/types";
import { P, type PermissionCode } from "./codes";
import { HIDDEN_PERMISSIONS, SHOWN_DOMAINS } from "./shownDomains";

/** The two businesses: they have projects, clients and money. */
export type Domain = "design" | "execution";
export type Role = "super_admin" | "admin" | "employee";

export const DOMAINS: Domain[] = ["design", "execution"];

/** Permissions that only the company layer uses. Holding any of them opens the company area. */
const COMPANY_CODES: PermissionCode[] = [
    P.COMPANY_VIEW,
    P.OVERHEAD_MANAGE,
    P.SALARY_VIEW,
    P.SCHEDULE_MANAGE,
];

/**
 * What the signed-in person may see and do, from GET /api/auth/me. The API checks all of it again on every
 * request; this only decides what the client shows.
 */
export type Permissions = {
    role: Role;
    /** Their own domain; null for super admins. */
    homeDomain: Domain | null;
    /** The businesses they may enter: their own, plus any a domain-limited grant opens, of those this demo shows. */
    visibleDomains: Domain[];
    /** They may enter the Website area: website staff, super admins, or anyone given a website permission. */
    hasWebsiteArea: boolean;
    /** Website staff: the website is their home, and they belong to no business. */
    isWebsiteStaff: boolean;
    /** They may enter the Social media area: its staff, super admins, or anyone given a social media permission. */
    hasSocialArea: boolean;
    /** Social media staff: the area is their home, and they belong to no business. */
    isSocialStaff: boolean;
    /** They may enter Lead Search: super admins, or anyone given a lead search permission. It has no staff. */
    hasLeadsArea: boolean;
    /** They may enter the Talent area: its staff, super admins, or anyone given a talent permission. */
    hasTalentArea: boolean;
    /** Talent staff: the area is their home, and they belong to no business. */
    isTalentStaff: boolean;
    has(code: PermissionCode): boolean;
    /** How many permissions they hold, of those this demo shows. */
    count: number;
    hasAny(...codes: PermissionCode[]): boolean;
    hasAll(...codes: PermissionCode[]): boolean;
    canSeeDomain(domain: string | null | undefined): domain is Domain;
    /** Admins and super admins get the admin workspace; employees the employee one. */
    isAdmin: boolean;
    isSuperAdmin: boolean;
    /** They hold at least one company-layer permission. */
    hasCompanyArea: boolean;
};

export function permissionsOf(user: Pick<CurrentUser, "role" | "domain" | "visibleDomains" | "permissions">): Permissions {
    const held = new Set(user.permissions);
    HIDDEN_PERMISSIONS.forEach((code) => held.delete(code));
    const visible = DOMAINS.filter((d) => SHOWN_DOMAINS.includes(d) && user.visibleDomains.includes(d));
    const role = (["super_admin", "admin", "employee"].includes(user.role) ? user.role : "employee") as Role;
    const has = (code: PermissionCode) => held.has(code);

    return {
        role,
        homeDomain: user.domain === "design" || user.domain === "execution" ? user.domain : null,
        visibleDomains: visible,
        has,
        count: held.size,
        hasAny: (...codes) => codes.some(has),
        hasAll: (...codes) => codes.every(has),
        canSeeDomain: (domain): domain is Domain => visible.includes(domain as Domain),
        hasWebsiteArea: user.visibleDomains.includes("website"),
        isWebsiteStaff: user.domain === "website",
        hasSocialArea: user.visibleDomains.includes("social"),
        isSocialStaff: user.domain === "social",
        hasLeadsArea: user.visibleDomains.includes("leads"),
        hasTalentArea: user.visibleDomains.includes("talent"),
        isTalentStaff: user.domain === "talent",
        isAdmin: role !== "employee",
        isSuperAdmin: role === "super_admin",
        hasCompanyArea: COMPANY_CODES.some(has),
    };
}

/** The label under a person's name in the sidebar: their access level, or an employee's position. */
export function accessLabel(permissions: Permissions, position: string | null | undefined): string {
    if (permissions.isSuperAdmin) return "Super admin";
    if (permissions.isWebsiteStaff) return "Website admin";
    if (permissions.isSocialStaff) return "Social media admin";
    if (permissions.isTalentStaff) return "Talent admin";
    if (permissions.isAdmin) return "Admin";
    return position || "Employee";
}
