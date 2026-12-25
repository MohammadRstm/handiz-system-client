import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { http } from "@/api/http";
import { keys, useInvalidate } from "@/api/keys";
import type { Schemas } from "@/api/types";

export type Leads = Schemas["SocialLeadsResponse"];
export type LeadRow = Schemas["SocialLeadRowResponse"];
export type Lead = Schemas["SocialLeadResponse"];
export type LeadStatus = Schemas["SocialLeadStatus"];
/** The status is always sent: the API takes one left out as "new". */
export type LeadUpdate = Schemas["UpdateSocialLeadRequest"] & Required<Pick<Schemas["UpdateSocialLeadRequest"], "status">>;

const LEADS = "/social/leads";

/** campaignId is an ad's (a SocialAdCampaign's): the leads it brought. */
export type LeadsParams = { status?: LeadStatus; search?: string; campaignId?: number; page: number; pageSize: number };

/** A page of leads, newest first, with how many are new (social_leads:view). Empty filters are left out. */
export function useLeads(params: LeadsParams) {
    const asked = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== "")) as LeadsParams;
    return useQuery({
        queryKey: keys.social.leads.list(asked),
        queryFn: async () => (await http.get<Leads>(LEADS, { params: asked })).data,
        placeholderData: keepPreviousData,
    });
}

/** One lead with every answer it gave. */
export function useLead(id: number | null) {
    return useQuery({
        queryKey: keys.social.leads.one(id ?? 0),
        queryFn: async () => (await http.get<Lead>(`${LEADS}/${id}`)).data,
        enabled: id != null,
    });
}

/** How a lead was handled: its status, a note, and the client it became (only with became_client). */
export function useUpdateLead(id: number) {
    const invalidate = useInvalidate();
    return useMutation({
        mutationFn: async (body: LeadUpdate) => (await http.patch<Lead>(`${LEADS}/${id}`, body)).data,
        onSuccess: () => { void invalidate(keys.social.leads.all); },
    });
}

export const LEAD_STATUS: Record<LeadStatus, { label: string; badge: string }> = {
    new: { label: "New", badge: "badge badge-new" },
    contacted: { label: "Contacted", badge: "badge badge-hold" },
    became_client: { label: "Became a client", badge: "badge badge-active" },
    not_interested: { label: "Not interested", badge: "badge" },
};
