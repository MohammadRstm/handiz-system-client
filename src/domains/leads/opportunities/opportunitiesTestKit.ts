import { http, HttpResponse, type RequestHandler } from "msw";
import type {
    CreateOpportunity, Opportunity, OpportunityContact, OpportunityNote, OpportunityRow, OpportunitySummary, MoveOpportunity, UpdateOpportunity,
} from "./opportunitiesApi";

/** What the opportunity board's tests share: the API's shapes as small builders, and an API that answers what a test puts in it. */

export const opportunitiesPath = "/api/opportunities";

export const opportunityRowOf = (id: number, change: Partial<OpportunityRow> = {}): OpportunityRow => ({
    id, name: `New campus ${id}`, organisation: `Cedar School ${id}`, service: "architecture", market: "LB", city: "Beirut", source: "referral",
    stage: "contacted", stageSince: "2026-12-10T09:00:00Z", owner: { id: 1, name: "Rana Test" }, nextStep: "Call the office", nextStepOn: "2027-01-05",
    late: false, lostReason: null, closedAt: null,
    ...change,
});

/** Cedar School's campus at Contacted, with a contact and two lines of history. */
export const opportunityOf = (id: number, change: Partial<Opportunity> = {}, row: Partial<OpportunityRow> = {}): Opportunity => ({
    summary: opportunityRowOf(id, { name: "New campus", organisation: "Cedar School", ...row }),
    introducedBy: null, madeFrom: null, contact: { name: "Hala Nassar", role: "Head of facilities", email: "hala@cedar.test", phone: "+961 1 555 100", deletedOn: null },
    canKeepContact: true, client: null, sameCompany: [],
    history: [
        { id: 2, kind: "moved", fromStage: "research", toStage: "contacted", text: "They want a proposal in January.", by: { id: 1, name: "Rana Test" }, at: "2026-12-10T09:00:00Z" },
        { id: 1, kind: "created", fromStage: null, toStage: "research", text: "Call the office (by 2026-12-10)", by: { id: 1, name: "Rana Test" }, at: "2026-12-09T09:00:00Z" },
    ],
    createdBy: { id: 1, name: "Rana Test" }, createdAt: "2026-12-09T09:00:00Z", updatedAt: "2026-12-10T09:00:00Z",
    ...change,
});

export const summaryOf = (change: Partial<OpportunitySummary> = {}): OpportunitySummary => ({
    open: { research: 1, contacted: 1, meeting: 0, proposal: 1, won: 0 }, late: 1, withoutNextStep: 1, monthStart: "2026-12-01",
    reachedThisMonth: { research: 9, contacted: 6, meeting: 4, proposal: 3, won: 2 },
    ...change,
});

/**
 * The board's API, answering what is in `box`: its cards, the opportunity a record made (`made`), and one opportunity.
 * It keeps each list asked for (`asked`) and each change sent, by what it was.
 */
export function liveOpportunities(items: OpportunityRow[] = []) {
    const box = {
        items,
        total: null as number | null,
        made: null as OpportunityRow | null,
        one: opportunityOf(1),
        summary: summaryOf(),
        asked: [] as Record<string, string>[],
        created: [] as CreateOpportunity[],
        updated: [] as UpdateOpportunity[],
        moved: [] as MoveOpportunity[],
        notes: [] as OpportunityNote[],
        contacts: [] as OpportunityContact[],
        won: [] as number[],
        deleted: [] as number[],
    };
    const kept = async <T,>(request: Request, into: T[]) => {
        into.push((await request.json()) as T);
        return HttpResponse.json(box.one);
    };
    const handlers: RequestHandler[] = [
        http.get(opportunitiesPath, ({ request }) => {
            const asked = Object.fromEntries(new URL(request.url).searchParams);
            if (asked.leadId || asked.websiteEnquiryId || asked.socialLeadId) {
                return HttpResponse.json({ items: box.made ? [box.made] : [], total: box.made ? 1 : 0, page: 1, pageSize: 1 });
            }
            box.asked.push(asked);
            return HttpResponse.json({ items: box.items, total: box.total ?? box.items.length, page: Number(asked.page), pageSize: 100 });
        }),
        // before :id, which would take them for one
        http.get(`${opportunitiesPath}/summary`, () => HttpResponse.json(box.summary)),
        http.get(`${opportunitiesPath}/owners`, () => HttpResponse.json({ items: [{ id: 12, name: "Omar Said" }, { id: 1, name: "Rana Test" }] })),
        http.get(`${opportunitiesPath}/:id`, () => HttpResponse.json(box.one)),
        http.post(opportunitiesPath, async ({ request }) => {
            box.created.push((await request.json()) as CreateOpportunity);
            box.made = box.one.summary;
            return HttpResponse.json(box.one, { status: 201 });
        }),
        http.patch(`${opportunitiesPath}/:id`, ({ request }) => kept(request, box.updated)),
        http.post(`${opportunitiesPath}/:id/move`, ({ request }) => kept(request, box.moved)),
        http.post(`${opportunitiesPath}/:id/notes`, ({ request }) => kept(request, box.notes)),
        http.put(`${opportunitiesPath}/:id/contact`, ({ request }) => kept(request, box.contacts)),
        http.post(`${opportunitiesPath}/:id/win`, async ({ request }) => {
            box.won.push(((await request.json()) as { clientId: number }).clientId);
            return HttpResponse.json(box.one);
        }),
        http.delete(`${opportunitiesPath}/:id`, ({ params }) => {
            box.deleted.push(Number(params.id));
            return new HttpResponse(null, { status: 204 });
        }),
    ];
    return { box, handlers };
}
