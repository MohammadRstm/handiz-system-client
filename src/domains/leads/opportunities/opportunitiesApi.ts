import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { toApiError } from "@/api/errors";
import { http } from "@/api/http";
import { keys, useInvalidate } from "@/api/keys";
import type { Schemas } from "@/api/types";

export type Opportunities = Schemas["OpportunitiesResponse"];
export type OpportunityRow = Schemas["OpportunityRowResponse"];
export type Opportunity = Schemas["OpportunityResponse"];
export type OpportunityEvent = Schemas["OpportunityEventResponse"];
export type OpportunitySummary = Schemas["OpportunitySummaryResponse"];
export type OpportunityOwners = Schemas["OpportunityOwnersResponse"];
export type OpportunityStage = NonNullable<Schemas["OpportunityStage"]>;
export type OpportunitySource = NonNullable<Schemas["OpportunitySource"]>;
export type OpportunityLostReason = NonNullable<Schemas["OpportunityLostReason"]>;
export type OpportunityShow = Schemas["OpportunityShow"];
export type OpportunityDetails = Schemas["OpportunityDetailsRequest"];
export type OpportunityNextStep = Schemas["OpportunityNextStepRequest"];
export type CreateOpportunity = Schemas["CreateOpportunityRequest"];
export type UpdateOpportunity = Schemas["UpdateOpportunityRequest"];
export type MoveOpportunity = Schemas["MoveOpportunityRequest"];
export type OpportunityNote = Schemas["AddOpportunityNoteRequest"];
export type OpportunityContact = Schemas["OpportunityContactRequest"];

const ROOT = "/opportunities";

/** The lead, website enquiry or ad lead an opportunity is made from: one of them. */
export type OpportunityRecord = { leadId: number } | { websiteEnquiryId: number } | { socialLeadId: number };

export type OpportunitiesParams = {
    show?: OpportunityShow;
    source?: OpportunitySource;
    ownerId?: number;
    late?: boolean;
    withoutNextStep?: boolean;
    search?: string;
    page: number;
    pageSize: number;
};

/** A page of the board: the soonest next step first, and the last closed first among the closed ones. Empty filters are left out. */
export function useOpportunities(params: OpportunitiesParams) {
    const asked = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== "" && v !== false)) as OpportunitiesParams;
    return useQuery({
        queryKey: keys.opportunities.list(asked),
        queryFn: async () => (await http.get<Opportunities>(ROOT, { params: asked })).data,
        placeholderData: keepPreviousData,
    });
}

/** Where the open ones stand, and how many reached each stage this month. */
export function useOpportunitySummary() {
    return useQuery({
        queryKey: keys.opportunities.summary,
        queryFn: async () => (await http.get<OpportunitySummary>(`${ROOT}/summary`)).data,
    });
}

/** Who may own one: everyone who can see the board. */
export function useOpportunityOwners() {
    return useQuery({
        queryKey: keys.opportunities.owners,
        queryFn: async () => (await http.get<OpportunityOwners>(`${ROOT}/owners`)).data,
    });
}

/** One opportunity with its contact and its history. */
export function useOpportunity(id: number | null) {
    return useQuery({
        queryKey: keys.opportunities.one(id ?? 0),
        queryFn: async () => (await http.get<Opportunity>(`${ROOT}/${id}`)).data,
        enabled: id != null,
    });
}

/** The opportunity made from a record, open or closed, or none. Asked only by whoever sees the board. */
export function useOpportunityFrom(record: OpportunityRecord, enabled: boolean) {
    const params = { ...record, show: "all", page: 1, pageSize: 1 };
    return useQuery({
        queryKey: keys.opportunities.list(params),
        queryFn: async () => (await http.get<Opportunities>(ROOT, { params })).data.items[0] ?? null,
        enabled,
    });
}

/** Adds one, by hand or from a record (opportunity:manage). Making one from a lead shortlists the lead. */
export function useCreateOpportunity() {
    const invalidate = useInvalidate();
    return useMutation({
        mutationFn: async (body: CreateOpportunity) => (await http.post<Opportunity>(ROOT, body)).data,
        onSuccess: (_, body) => { void invalidate(keys.opportunities.all, ...(body.leadId != null ? [keys.leadSearch.leads.all] : [])); },
        // someone else made one from the same record: the record's own button becomes a link to it
        onError: (error) => { if (toApiError(error).code === "opportunity_exists") void invalidate(keys.opportunities.all); },
    });
}

function useChange<Body>(send: (body: Body) => Promise<{ data: Opportunity }>) {
    const invalidate = useInvalidate();
    return useMutation({
        mutationFn: async (body: Body) => (await send(body)).data,
        onSuccess: () => { void invalidate(keys.opportunities.all); },
    });
}

/** Changes the details, the owner or the next step: only the parts given (opportunity:manage). */
export const useUpdateOpportunity = (id: number) => useChange((body: UpdateOpportunity) => http.patch<Opportunity>(`${ROOT}/${id}`, body));

/** Moves it to another stage, loses it with a reason, or opens a closed one again (opportunity:manage). */
export const useMoveOpportunity = (id: number) => useChange((body: MoveOpportunity) => http.post<Opportunity>(`${ROOT}/${id}/move`, body));

export const useAddOpportunityNote = (id: number) => useChange((body: OpportunityNote) => http.post<Opportunity>(`${ROOT}/${id}/notes`, body));

/** Saves the person to talk to, all of it each time; everything empty takes the contact off (opportunity:manage). */
export const useSaveOpportunityContact = (id: number) => useChange((body: OpportunityContact) => http.put<Opportunity>(`${ROOT}/${id}/contact`, body));

/** Won, with the client it became. The enquiry or ad lead it was made from became that client too. */
export function useWinOpportunity(id: number) {
    const invalidate = useInvalidate();
    return useMutation({
        mutationFn: async (clientId: number) => (await http.post<Opportunity>(`${ROOT}/${id}/win`, { clientId })).data,
        onSuccess: () => { void invalidate(keys.opportunities.all, keys.clients.all, keys.social.enquiries.all, keys.social.leads.all); },
    });
}

/** Deletes it with its history, for good (opportunity:manage). */
export function useDeleteOpportunity(id: number) {
    const invalidate = useInvalidate();
    return useMutation({
        mutationFn: async () => { await http.delete(`${ROOT}/${id}`); },
        onSuccess: () => { void invalidate(keys.opportunities.all); },
    });
}

/** The stages of open work, in the order it moves through them. */
export const OPEN_STAGES = ["research", "contacted", "meeting", "proposal"] as const satisfies readonly OpportunityStage[];

export const isOpenStage = (stage: OpportunityStage) => stage !== "won" && stage !== "lost";

export const STAGE: Record<OpportunityStage, { label: string; badge: string; hint: string }> = {
    research: { label: "Research", badge: "badge badge-new", hint: "Finding out about the work. Nobody has been in touch with them yet." },
    contacted: { label: "Contacted", badge: "badge badge-new", hint: "Someone has been in touch with them." },
    meeting: { label: "Meeting", badge: "badge badge-hold", hint: "A meeting is set, or has been held." },
    proposal: { label: "Proposal", badge: "badge badge-hold", hint: "A proposal is being written, or is with them." },
    won: { label: "Won", badge: "badge badge-active", hint: "They became a client." },
    lost: { label: "Lost", badge: "badge badge-archived", hint: "It went no further." },
};

export const SOURCE: Record<OpportunitySource, string> = {
    lead_search: "Lead Search", enquiry: "Website enquiry", lead_ad: "Ad form", referral: "Referral", past_client: "Past client",
    partner: "Partner", event: "Event", other: "Other",
};

/** How work added by hand was found. A lead, an enquiry or an ad lead says it for itself. */
export const TYPED_SOURCES = ["referral", "past_client", "partner", "event", "other"] as const satisfies readonly OpportunitySource[];

export const isTypedSource = (source: OpportunitySource) => (TYPED_SOURCES as readonly OpportunitySource[]).includes(source);

export const LOST_REASON: Record<OpportunityLostReason, string> = {
    architect_appointed: "An architect was already appointed", price: "Price", no_reply: "No reply", not_a_fit: "Not a fit",
    cancelled: "The project was cancelled", other: "Another reason",
};

/** The API's limits, so a field stops where it would refuse. */
export const MAX = { name: 160, organisation: 200, city: 80, introducedBy: 120, nextStep: 300, note: 900, contactName: 200, contactRole: 120, email: 254 };
