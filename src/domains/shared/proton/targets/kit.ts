import { matchPath } from "react-router";
import type { Schemas } from "@/api/types";
import type { Domain, Permissions } from "@/app/permissions/permissions";
import { canOpen, companyRoutes, leadsRoutes, socialRoutes, talentRoutes, websiteRoutes, type CompanyRoute } from "@/app/routing/routeTable";
import type { LogWorkOptions } from "@/domains/design/work/logWorkStore";

/*
 * What every area's Proton targets are built from: where a target opens here, what Proton asked for, and the helpers
 * that check the person's own route access before anything opens. Each area keeps its own targets in its own file
 * beside this one (the API's Proton/Ui/Targets is the same split); surfaces.ts, records.ts and uiCommands.ts put
 * them together.
 */

export type ProtonSurface = NonNullable<Schemas["ProtonSurface"]>;
export type ProtonRecordKind = NonNullable<Schemas["ProtonRefType"]>;
export type ProtonPageName = NonNullable<Schemas["ProtonPage"]>;

/** The areas that are no business: each has its own pages, and its own copy of the pages every area has. */
export type ServiceArea = "website" | "social" | "leads" | "talent";

/** Where a target opens: a route of this app (its own link opens it), an opener a showing page registered, or the log work window. */
export type SurfaceTarget = { kind: "go"; path: string } | { kind: "opener"; id: string } | { kind: "log_work"; options?: LogWorkOptions };

/**
 * What Proton asked a window for. `itemId`: a project file, for its comments or its thread in the discussion, or the
 * record a window opens on. `current`: the business the person is in, null outside one (the company area or a
 * service's), undefined when not known. `area`: the service area it opens in, when it does.
 */
export type Ask = {
    p: Permissions; domain: Domain | null; current?: Domain | null; id: number | null; section: string | null; tab: string | null; itemId?: number | null;
    /** A day (YYYY-MM-DD): a new social media post's, a log's, a week's. */
    day?: string | null;
    area?: ServiceArea | null;
    /** One of the target's own choices, as the API names it (overtime, round_off, overdue). */
    option?: string | null;
};

/** What Proton asked a record for: its id, the business or service area it is in, and the record it belongs to, when it has one. */
export type RecordAsk = { p: Permissions; domain: Domain | null; current: Domain | null; area: ServiceArea | null; id: number; parentId: number | null };

/** What Proton asked a page for, beyond the page itself: the query it opens on comes from these. */
export type PageAsk = { p: Permissions; parentId: number | null; option: string | null; tab: string | null; itemId: number | null };

export type SurfaceFn = (a: Ask) => SurfaceTarget | null;
export type RecordFn = (a: RecordAsk) => SurfaceTarget | null;
/** The query (without "?") a page opens on, or null for none. */
export type PageQueryFn = (a: PageAsk) => string | null;

const SERVICES: Record<ServiceArea, { routes: CompanyRoute[]; open: (p: Permissions) => boolean }> = {
    website: { routes: websiteRoutes, open: (p) => p.hasWebsiteArea },
    social: { routes: socialRoutes, open: (p) => p.hasSocialArea },
    leads: { routes: leadsRoutes, open: (p) => p.hasLeadsArea },
    talent: { routes: talentRoutes, open: (p) => p.hasTalentArea },
};

export const isServiceArea = (v: unknown): v is ServiceArea => typeof v === "string" && Object.hasOwn(SERVICES, v);

export const inArea = (a: Ask, path: string, allowed = true): SurfaceTarget | null =>
    allowed && a.domain && canOpen(a.p, a.domain, path.split("?")[0]) ? { kind: "go", path: `/${a.domain}/${path}` } : null;
export const inCompany = (a: Ask, path: string, allowed = true): SurfaceTarget | null =>
    allowed && companyRoutes.find((r) => r.path === path.split("?")[0])?.access(a.p) ? { kind: "go", path: `/company/${path}` } : null;
export const onRecord = (a: Ask, page: "projects" | "clients", query: string, allowed: boolean) =>
    a.id != null ? inArea(a, `${page}/${a.id}?${query}`, allowed) : null;

/** In a service area, for those who may enter it and whose own access opens the page (such as "posts/12" or "settings?section=media"). */
export function inService(p: Permissions, area: ServiceArea | null | undefined, path: string, allowed = true): SurfaceTarget | null {
    if (!allowed || !area) return null;
    const service = SERVICES[area];
    const pathname = `/${path.split("?")[0]}`;
    const route = service.routes.find((r) => matchPath(`/${r.path}`, pathname));
    return service.open(p) && route?.access(p) ? { kind: "go", path: `/${area}/${path}` } : null;
}

/** In the Website area, which isn't a business: for those who may enter it and open the page. */
export const inWebsite = (a: Ask, path: string, allowed = true): SurfaceTarget | null => inService(a.p, "website", path, allowed);
/** A Design project's files and client portal tabs: the page itself works out who may see which part. */
export const onDesignProject = (a: Ask, query: string, allowed = true) => (a.domain === "design" ? onRecord(a, "projects", query, allowed) : null);

/**
 * One area's targets. Each area file declares its own with `satisfies AreaTargets`, so its keys stay known and the
 * joined lists (SURFACES, RECORDS) fail to compile while any target is missing. No two areas name the same target.
 */
export type AreaTargets = {
    surfaces: Partial<Record<ProtonSurface, SurfaceFn>>;
    records: Partial<Record<ProtonRecordKind, RecordFn>>;
    /** The query a page opens on from what Proton named with it (a parent project, an option, a tab), joined to the page's own. */
    pageQueries?: Partial<Record<ProtonPageName, PageQueryFn>>;
};
