import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { http } from "@/api/http";
import type { Schemas } from "@/api/types";

export type CompanyFacts = Schemas["ProtonCompanyFactsResponse"];
export type CompanyFact = Schemas["ProtonCompanyFactResponse"];
export type FactAudience = Schemas["ProtonFactAudience"];

/** A fact is one line: the API refuses a longer one. */
export const FACT_MAX = 280;

// outside Proton's own keys, so a fact Proton saves with a card shows here once it is confirmed
const key = ["company-facts"] as const;

/** The company facts Proton tells the person, or all of them for someone who manages the company's settings. */
export function useCompanyFacts(enabled = true) {
    return useQuery({
        queryKey: key,
        queryFn: async () => (await http.get<CompanyFacts>("/proton/company-facts")).data,
        enabled,
    });
}

/** Saves a fact, for everyone or only those who see the money, and perhaps one area. */
export function useSaveCompanyFact() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (body: { text: string; audience: FactAudience; domain: string | null }) =>
            (await http.post<CompanyFact>("/proton/company-facts", body)).data,
        onSuccess: () => void queryClient.invalidateQueries({ queryKey: key }),
    });
}

/** Removes a fact: Proton no longer tells it to anyone. */
export function useRemoveCompanyFact() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (id: string) => { await http.delete(`/proton/company-facts/${id}`); },
        onSettled: () => void queryClient.invalidateQueries({ queryKey: key }),
    });
}
