import { P } from "@/app/permissions/codes";
import type { Domain, Permissions } from "@/app/permissions/permissions";
import { canOpen } from "@/app/routing/routeTable";
import { onRecord, type AreaTargets, type SurfaceTarget } from "./kit";

const site = (a: { domain: Domain | null }) => a.domain === "execution";

/**
 * A site's BOQs part with one flag on it (?boq=<id>, new-draft, new-client, new-vo, plus ?boqsend=1). A BOQ author
 * without the sites list has no site page: their own page for the site (boq-sites/:id) shows the same BOQs panel,
 * but only for what an author does, so `author` says whether this window is theirs to open there.
 */
function boqsAt(p: Permissions, domain: Domain | null, siteId: number | null, query: string, allowed: boolean, author = false): SurfaceTarget | null {
    if (!allowed || domain !== "execution" || siteId == null) return null;
    if (canOpen(p, domain, `projects/${siteId}`)) return { kind: "go", path: `/${domain}/projects/${siteId}?tab=financials&part=boqs&${query}` };
    return author && canOpen(p, domain, `boq-sites/${siteId}`) ? { kind: "go", path: `/${domain}/boq-sites/${siteId}?${query}` } : null;
}

/** Execution's own windows and records: a site's expenses, labour, staff, BOQs and VOs, and its pocket money. */
export const EXECUTION_TARGETS = {
    surfaces: {
        // the add expenses sheet is the API's `canAdd` (material:create); its key keeps the phone-era name
        new_site_expense: (a) => onRecord(a, "projects", "tab=financials&part=expenses&view=expenses&materials=add", site(a) && a.p.has(P.MATERIAL_CREATE)),
        // a week by any day in it, or this week; the Expenses part's labour view reads it
        labour_week: (a) => onRecord(a, "projects", `tab=financials&part=expenses&view=labour&labour=${a.day ?? "current"}`, site(a)),
        // the Site staff part's Change window: the page offers it with project:edit
        site_staff: (a) => onRecord(a, "projects", "tab=financials&part=staff&staff=edit", site(a) && a.p.has(P.PROJECT_EDIT)),
        // an author starts drafts on their own page for the site; client BOQs, VOs and sending are the site's pricing managers'
        new_boq_draft: (a) => boqsAt(a.p, a.domain, a.id, "boq=new-draft", a.p.has(P.BOQ_CREATE), true),
        new_client_boq: (a) => boqsAt(a.p, a.domain, a.id, "boq=new-client", a.p.has(P.PROJECT_PRICING_MANAGE)),
        new_site_vo: (a) => boqsAt(a.p, a.domain, a.id, "boq=new-vo", a.p.has(P.PROJECT_PRICING_MANAGE)),
        // one BOQ or VO in its editor: the API read it for this person (the site's owner too), and an author opens it on their own page
        view_boq: (a) => (a.itemId != null ? boqsAt(a.p, a.domain, a.id, `boq=${a.itemId}`, true, true) : null),
        // the BOQ opens in its editor with the send window on it; nothing is sent until the person sends it
        send_boq: (a) => (a.itemId != null ? boqsAt(a.p, a.domain, a.id, `boq=${a.itemId}&boqsend=1`, a.p.has(P.PROJECT_PRICING_MANAGE)) : null),
        // moving a site's money to the pocket, from its Financials, with the round-off filled in when asked for
        to_pocket: (a) => onRecord(a, "projects", `money=to-pocket${a.option === "round_off" ? "&round=1" : ""}`, a.domain === "execution" && a.p.has(P.FINANCIAL_VIEW)),
    },
    records: {
        // the API read the BOQ for this person, as the page does (the site's owner too): the site page, or an author's own, opens it
        boq: (a) => (a.parentId != null
            ? boqsAt(a.p, a.domain, a.parentId, `boq=${a.id}`, true, true)
            : null),
    },
} satisfies AreaTargets;
