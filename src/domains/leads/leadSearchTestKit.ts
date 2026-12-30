import { http, HttpResponse, type RequestHandler } from "msw";
import { liveOpportunities } from "./opportunities/opportunitiesTestKit";
import type {
    Estimate, Lead, LeadRow, Leads, LeadUpdate, Objective, ObjectiveRequest, Objectives, Profile, ProfileUpdate, Search, SearchDetail, Searches,
} from "./leadSearchApi";

/** What the Lead Search tests share: the API's shapes as small builders, and an API that answers what a test puts in it. */

export const root = "/api/lead-search";

export const leadRowOf = (id: number, change: Partial<LeadRow> = {}): LeadRow => ({
    id, organisation: `Cedar School ${id}`, privatePerson: false, url: `https://school${id}.test/tender`, market: "LB", language: "en",
    label: "qualified_explicit", status: "new", stage: "tender", intent: "explicit", service: "architecture", score: 82.5,
    deadline: "2027-01-15", publishedOn: "2026-12-01", dateSource: "page", checkedAt: "2026-12-09T08:00:00Z", clientMatch: null,
    ...change,
});

/** Cedar School's call for an architect, with a quote for each field and one that rests on the check's word. */
export const leadOf = (id: number, change: Partial<Lead> = {}): Lead => {
    const url = `https://school${id}.test/tender`;
    return {
        id, organisation: "Cedar School", privatePerson: false, url, market: "LB", city: "Beirut", language: "en",
        label: "qualified_explicit", labelReason: "The page asks for an architect for a new campus.", status: "new",
        stage: "tender", intent: "explicit", service: "architecture", score: 82.5, description: "A new primary school campus",
        deadline: "2027-01-15", publishedOn: "2026-12-01", dateSource: "page", checkedAt: "2026-12-09T08:00:00Z",
        evidence: [
            { id: 1, field: "organisation", quote: "Cedar School invites architects", pageUrl: url, confirmed: true, source: "check", createdAt: "2026-12-09T08:00:00Z" },
            { id: 2, field: "service", quote: "full architectural design of the new campus", pageUrl: url, confirmed: true, source: "check", createdAt: "2026-12-09T08:00:00Z" },
            { id: 3, field: "deadline", quote: "Offers are due by 15 January 2027", pageUrl: `https://school${id}.test/terms.pdf`, confirmed: false, source: "check", createdAt: "2026-12-09T08:00:00Z" },
        ],
        foundBy: [{ objectiveCode: "EN-02", approach: "exa_search", runId: 3 }, { objectiveCode: "EN-02", approach: "exa_search", runId: 4 }],
        client: null, note: null, decidedBy: null, decidedAt: null, canLookDeeper: true, deeperLookEstimateUsd: 0.6,
        lookedIntoAt: null, deeperLookNote: null,
        ...change,
    };
};

export const searchOf = (id: number, change: Partial<Search> = {}): Search => ({
    id, kind: "search", status: "completed", stopReason: null, cancelRequested: false, leadId: null,
    startedBy: { id: 1, name: "Rana Haddad" }, queuedAt: "2026-12-09T07:00:00Z", startedAt: "2026-12-09T07:00:05Z", finishedAt: "2026-12-09T07:20:00Z",
    objectives: 40, approachA: 6, results: 310, kept: 52, checked: 30, qualified: 4, estimateUsd: 6.4, capUsd: 10, spentUsd: 5.92,
    ...change,
});

export const estimateOf = (change: Partial<Estimate> = {}): Estimate => ({
    canStart: true, blocker: null, objectives: 40, exaSearches: 120, exaUsd: 0.6, triageUsd: 0.9, approachA: 6, approachAUsd: 1.8,
    pagesToCheck: 30, checkUsd: 3.1, totalUsd: 6.4, searchCapUsd: 10, mostItCanSpendUsd: 10, month: { spentUsd: 12.5, capUsd: 70, leftUsd: 57.5 },
    ...change,
});

export const profileOf = (change: Partial<Profile> = {}): Profile => ({
    canEdit: true, description: "Architecture and interior design for homes, schools and offices.",
    services: ["Architecture", "Interior design"], projectTypes: ["Villas", "Schools"], idealClients: ["Schools planning a campus"],
    signals: ["A call for architects"], exclusions: ["Jobs for staff"],
    markets: [{ code: "LB", name: "Lebanon", languages: ["ar", "en"] }, { code: "AE", name: "United Arab Emirates", languages: ["en"] }],
    pagesToCheck: 30, updatedAt: "2026-12-08T10:00:00Z", updatedBy: { id: 1, name: "Rana Haddad" },
    ...change,
});

export const objectiveOf = (id: number, change: Partial<Objective> = {}): Objective => ({
    id, code: `EN-0${id}`, market: "LB", language: "en", dialect: false, city: null, category: "Schools and universities", window: "tender",
    intent: "explicit", brief: "Schools asking for architects for a new building.", queries: ["school tender architect Lebanon"],
    active: true, highValue: false, needsReview: false, updatedAt: "2026-12-08T10:00:00Z",
    ...change,
});

/**
 * Lead Search's API, answering what is in `box`. It keeps each leads query asked (`asked`), each PATCH (`patches`),
 * each start (`started`, `deeperLooks`), each cancel (`cancelled`) and each saved profile or objective.
 */
export function liveLeadSearch() {
    const box = {
        leads: { items: [leadRowOf(1), leadRowOf(2, { organisation: null, privatePerson: true, label: "prospect_only", clientMatch: null })], page: 1, pageSize: 30, total: 2 } as Leads,
        asked: [] as Record<string, string>[],
        lead: leadOf(1),
        patches: [] as LeadUpdate[],
        deeperLooks: [] as number[],
        searches: { canRun: true, items: [searchOf(3)], page: 1, pageSize: 20, total: 1, month: { spentUsd: 12.5, capUsd: 70, leftUsd: 57.5 } } as Searches,
        detail: { run: searchOf(3), exaUsd: 0.62, anthropicUsd: 5.3 } as SearchDetail,
        estimate: estimateOf(),
        started: 0,
        cancelled: [] as number[],
        profile: profileOf(),
        savedProfiles: [] as ProfileUpdate[],
        objectives: { canEdit: true, items: [objectiveOf(1), objectiveOf(2, { code: "AR-01", language: "ar", needsReview: true, queries: ["مناقصة مدرسة"] }), objectiveOf(3, { active: false })] } as Objectives,
        savedObjectives: [] as { id: number | null; body: ObjectiveRequest }[],
    };
    const handlers: RequestHandler[] = [
        http.get(`${root}/leads`, ({ request }) => {
            box.asked.push(Object.fromEntries(new URL(request.url).searchParams));
            return HttpResponse.json(box.leads);
        }),
        http.get(`${root}/leads/:id`, () => HttpResponse.json(box.lead)),
        http.patch(`${root}/leads/:id`, async ({ request }) => {
            const body = (await request.json()) as LeadUpdate;
            box.patches.push(body);
            box.lead = {
                ...box.lead, status: body.status ?? box.lead.status, note: body.note === undefined ? box.lead.note : body.note || null,
                decidedBy: body.status ? { id: 1, name: "Rana Haddad" } : box.lead.decidedBy, decidedAt: body.status ? "2026-12-10T09:00:00Z" : box.lead.decidedAt,
            };
            return HttpResponse.json(box.lead);
        }),
        http.post(`${root}/leads/:id/deeper-look`, ({ params }) => {
            box.deeperLooks.push(Number(params.id));
            const run = searchOf(9, { kind: "deeper_look", status: "queued", leadId: Number(params.id), startedAt: null, finishedAt: null, spentUsd: 0 });
            box.detail = { run, exaUsd: 0, anthropicUsd: 0 };
            return HttpResponse.json(run, { status: 201 });
        }),
        // before searches/:id, which would take "estimate" for an id
        http.get(`${root}/searches/estimate`, () => HttpResponse.json(box.estimate)),
        http.get(`${root}/searches`, () => HttpResponse.json(box.searches)),
        http.get(`${root}/searches/:id`, () => HttpResponse.json(box.detail)),
        http.post(`${root}/searches`, () => {
            box.started++;
            return HttpResponse.json(searchOf(10, { status: "queued", startedAt: null, finishedAt: null, spentUsd: 0 }), { status: 201 });
        }),
        http.post(`${root}/searches/:id/cancel`, ({ params }) => {
            box.cancelled.push(Number(params.id));
            return HttpResponse.json(searchOf(Number(params.id), { status: "running", cancelRequested: true }));
        }),
        http.get(`${root}/settings`, () => HttpResponse.json(box.profile)),
        http.put(`${root}/settings`, async ({ request }) => {
            const body = (await request.json()) as ProfileUpdate;
            box.savedProfiles.push(body);
            return HttpResponse.json(box.profile);
        }),
        http.get(`${root}/objectives`, () => HttpResponse.json(box.objectives)),
        http.post(`${root}/objectives`, async ({ request }) => {
            const body = (await request.json()) as ObjectiveRequest;
            box.savedObjectives.push({ id: null, body });
            return HttpResponse.json(objectiveOf(9, body as Partial<Objective>), { status: 201 });
        }),
        http.put(`${root}/objectives/:id`, async ({ params, request }) => {
            const body = (await request.json()) as ObjectiveRequest;
            box.savedObjectives.push({ id: Number(params.id), body });
            return HttpResponse.json(objectiveOf(Number(params.id), body as Partial<Objective>));
        }),
        // no opportunity was made of any, unless a test's own board says so
        ...liveOpportunities().handlers,
    ];
    return { box, handlers };
}
