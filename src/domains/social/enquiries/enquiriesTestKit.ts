import { http, HttpResponse, type RequestHandler } from "msw";
import { liveOpportunities } from "@/domains/leads/opportunities/opportunitiesTestKit";
import type { Enquiries, Enquiry, EnquiryRow, EnquiryUpdate } from "./enquiriesApi";

/** What the enquiries tests share: the API's shapes as small builders, and an API that answers what a test puts in it. */

export const enquiriesPath = "/api/social/enquiries";

/** An enquiry that arrived by the Instagram link of a campaign, unless a test says otherwise. */
export const enquiryRowOf = (id: number, change: Partial<EnquiryRow> = {}): EnquiryRow => ({
    id, name: `Visitor ${id}`, email: `visitor${id}@mail.test`, phone: "+96170111222", messageStart: "We'd like a villa in Batroun.",
    source: "instagram", platform: "instagram", paid: false, campaignId: 3, campaignName: "Villa Beirut opening",
    receivedAt: "2026-12-09T08:30:00Z", status: "new", clientId: null, hasNote: false,
    ...change,
});

/** Nadine Haddad, new, who arrived by a campaign's Instagram link, unless a test says otherwise. */
export const enquiryOf = (id: number, change: Partial<Enquiry> = {}): Enquiry => ({
    id, name: "Nadine Haddad", email: "nadine@mail.test", phone: "+96170111222", message: "We'd like a villa in Batroun, on a slope above the sea.",
    source: "instagram", platform: "instagram", paid: false, campaignId: 3, campaignName: "Villa Beirut opening",
    receivedAt: "2026-12-09T08:30:00Z", status: "new", note: null, handledBy: null, handledAt: null, clientId: null, deletedOn: "2027-12-09",
    ...change,
});

/** A page of enquiries answering `box.page` (keeping each query asked), an enquiry answering `box.enquiry`, and a PATCH kept in `box.patches`. */
export function liveEnquiries(items: EnquiryRow[] = [
    enquiryRowOf(1, { name: "Nadine Haddad" }),
    enquiryRowOf(2, { status: "contacted", hasNote: true, platform: null, source: null, campaignId: null, campaignName: null }),
]) {
    const box = {
        page: { items, page: 1, pageSize: 30, totalCount: items.length, newCount: items.filter((i) => i.status === "new").length } as Enquiries,
        asked: [] as Record<string, string>[],
        enquiry: enquiryOf(1),
        patches: [] as EnquiryUpdate[],
    };
    const handlers: RequestHandler[] = [
        http.get(enquiriesPath, ({ request }) => {
            box.asked.push(Object.fromEntries(new URL(request.url).searchParams));
            return HttpResponse.json(box.page);
        }),
        http.get(`${enquiriesPath}/:id`, () => HttpResponse.json(box.enquiry)),
        http.patch(`${enquiriesPath}/:id`, async ({ request }) => {
            const body = (await request.json()) as EnquiryUpdate;
            box.patches.push(body);
            box.enquiry = {
                ...box.enquiry, status: body.status ?? box.enquiry.status, note: body.note ?? null, clientId: body.clientId ?? null, handledBy: "Maya",
                deletedOn: body.clientId != null ? null : box.enquiry.deletedOn,
            };
            return HttpResponse.json(box.enquiry);
        }),
        // no opportunity was made of any, unless a test's own board says so
        ...liveOpportunities().handlers,
    ];
    return { box, handlers };
}
