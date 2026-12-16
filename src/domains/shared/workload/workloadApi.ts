import { useQuery } from "@tanstack/react-query";
import { http } from "@/api/http";
import { keys } from "@/api/keys";
import type { Schemas } from "@/api/types";
import type { Domain } from "@/app/permissions/permissions";

export type Workload = Schemas["WorkloadResponse"];
export type WorkloadPerson = Schemas["WorkloadPersonResponse"];
export type WorkloadSign = Schemas["WorkloadSignResponse"];
export type WorkloadLevel = Schemas["WorkloadLevel"];

/**
 * Who of a business is overloaded and who has room, each from the API's stated rules with its facts (report:view).
 * Design employees by their hours and what is ahead of them, site staff by their sites. Hours only, never pay.
 */
export function useWorkload(domain: Domain, teamId: number | null) {
    return useQuery({
        queryKey: keys.dashboard.workload(domain, teamId),
        queryFn: async () => (await http.get<Workload>(`/reports/workload/${domain}`, { params: teamId ? { teamId } : {} })).data,
    });
}

/** Each level's words and badge colour, most loaded first. */
export const LEVELS: Record<WorkloadLevel, { label: string; cls: string }> = {
    overloaded: { label: "Overloaded", cls: "pill pill-neg" },
    busy: { label: "Busy", cls: "pill pill-low" },
    steady: { label: "Steady", cls: "" },
    has_room: { label: "Has room", cls: "pill pill-high" },
};
