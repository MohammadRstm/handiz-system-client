import { http, HttpResponse, type RequestHandler } from "msw";
import { liveOpportunities } from "@/domains/leads/opportunities/opportunitiesTestKit";
import type { Lead, LeadRow, Leads, LeadUpdate } from "./leadsApi";

/** What the leads tests share: the API's shapes as small builders, and an API that answers what a test puts in it. */

export const leadsPath = "/api/social/leads";

export const leadRowOf = (id: number, change: Partial<LeadRow> = {}): LeadRow => ({
    id, fullName: `Lead ${id}`, phone: "+96170111222", email: `lead${id}@mail.test`, formName: "Villa enquiry",
    campaignId: 3, campaignName: "Villa leads", sentAt: "2026-12-09T08:30:00Z", status: "new", clientId: null, hasNote: false,
    answers: [{ question: "When do you want to build?", answer: "Next spring" }],
    ...change,
});

/** Rana Saad, new, who answered when she wants to build, unless a test says otherwise. */
export const leadOf = (id: number, change: Partial<Lead> = {}): Lead => ({
    id, fullName: "Rana Saad", phone: "+96170111222", email: "rana@mail.test", formName: "Villa enquiry", campaignId: 3, campaignName: "Villa leads",
    sentAt: "2026-12-09T08:30:00Z", receivedAt: "2026-12-09T08:45:00Z", status: "new", note: null, handledByName: null, handledAt: null, clientId: null,
    answers: [{ question: "When do you want to build?", answer: "Next spring" }],
    ...change,
});

/** A page of leads answering `box.page` (keeping each query asked), a lead answering `box.lead`, and a PATCH kept in `box.patches`. */
export function liveLeads(items: LeadRow[] = [leadRowOf(1, { fullName: "Rana Saad" }), leadRowOf(2, { status: "contacted", hasNote: true })]) {
    const box = {
        page: { items, page: 1, pageSize: 30, totalCount: items.length, newCount: items.filter((i) => i.status === "new").length } as Leads,
        asked: [] as Record<string, string>[],
        lead: leadOf(1),
        patches: [] as LeadUpdate[],
    };
    const handlers: RequestHandler[] = [
        http.get(leadsPath, ({ request }) => {
            box.asked.push(Object.fromEntries(new URL(request.url).searchParams));
            return HttpResponse.json(box.page);
        }),
        http.get(`${leadsPath}/:id`, () => HttpResponse.json(box.lead)),
        http.patch(`${leadsPath}/:id`, async ({ request }) => {
            const body = (await request.json()) as LeadUpdate;
            box.patches.push(body);
            box.lead = { ...box.lead, status: body.status, note: body.note ?? null, clientId: body.clientId ?? null, handledByName: "Rana" };
            return HttpResponse.json(box.lead);
        }),
        // no opportunity was made of any, unless a test's own board says so
        ...liveOpportunities().handlers,
    ];
    return { box, handlers };
}
