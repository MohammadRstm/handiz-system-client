import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { http } from "@/api/http";
import { keys } from "@/api/keys";
import type { Schemas } from "@/api/types";

export type HiggsfieldBudget = Schemas["HiggsfieldBudgetResponse"];
export type HiggsfieldCapBody = Schemas["SetHiggsfieldCapRequest"];
export type HiggsfieldSource = Schemas["SocialGenerationSource"];

const BUDGET = "/social/generations/budget";

/** Higgsfield's spending this month against its cap, and where it went (higgsfield_budget:manage, super admins). */
export function useHiggsfieldBudget() {
    return useQuery({
        queryKey: keys.social.generations.budget,
        queryFn: async () => (await http.get<HiggsfieldBudget>(BUDGET)).data,
    });
}

/**
 * Sets the monthly cap from this month on; the API answers with the page as it now stands. The Make window's month and
 * estimates follow the new cap, so they are asked again.
 */
export function useSetHiggsfieldCap() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (body: HiggsfieldCapBody) => (await http.post<HiggsfieldBudget>(`${BUDGET}/caps`, body)).data,
        onSuccess: (budget) => {
            queryClient.setQueryData(keys.social.generations.budget, budget);
            void queryClient.invalidateQueries({
                queryKey: keys.social.generations.all,
                predicate: (q) => q.queryKey[2] !== "budget",
            });
        },
    });
}
