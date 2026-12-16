import type { Domain, Permissions } from "@/app/permissions/permissions";
import { areasOf } from "./areas";
import { companyNav, domainNav, leadsNav, socialNav, talentNav, websiteNav } from "./routeTable";

/** Where a domain starts for this person: its first sidebar item (overview for admins, Home (log-hours) for Design employees). */
export function domainHome(p: Permissions, domain: Domain): string {
    const first = domainNav(p, domain).find((item) => item.section !== "workspace");
    return first ? `/${domain}/${first.path}` : "/no-access";
}

/** Where the website area starts for this person: its first sidebar item. */
export function websiteHome(p: Permissions): string {
    const first = websiteNav(p).find((item) => item.section !== "workspace");
    return first ? `/website/${first.path}` : "/no-access";
}

/** Where the social media area starts for this person: its first sidebar item. */
export function socialHome(p: Permissions): string {
    const first = socialNav(p).find((item) => item.section !== "workspace");
    return first ? `/social/${first.path}` : "/no-access";
}

/** Where Lead Search starts for this person: its first sidebar item. */
export function leadsHome(p: Permissions): string {
    const first = leadsNav(p).find((item) => item.section !== "workspace");
    return first ? `/leads/${first.path}` : "/no-access";
}

/** Where the talent area starts for this person: its first sidebar item. */
export function talentHome(p: Permissions): string {
    const first = talentNav(p).find((item) => item.section !== "workspace");
    return first ? `/talent/${first.path}` : "/no-access";
}

/** Where someone lands after signing in: the launcher when they can reach several areas, otherwise their only one. */
export function homePath(p: Permissions): string {
    const areas = areasOf(p);
    if (areas.length > 1) return "/company";
    if (areas.length === 0) return "/no-access";
    if (areas[0] === "company") {
        const first = companyNav(p)[0];
        return first ? `/company/${first.path}` : "/no-access";
    }
    if (areas[0] === "website") return websiteHome(p);
    if (areas[0] === "social") return socialHome(p);
    if (areas[0] === "leads") return leadsHome(p);
    if (areas[0] === "talent") return talentHome(p);
    return domainHome(p, areas[0]);
}
