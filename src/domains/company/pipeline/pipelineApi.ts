import { useQuery } from "@tanstack/react-query";
import { http } from "@/api/http";
import { keys } from "@/api/keys";
import type { Schemas } from "@/api/types";

export type Pipeline = Schemas["PipelineResponse"];
export type PipelineBusiness = Schemas["PipelineBusinessResponse"];
export type PipelineLead = Schemas["PipelineLeadResponse"];

/**
 * The company's pipeline (financial:view and company:view): the leads worth a look (only for those who see Lead Search),
 * the open opportunities by stage (only for those who see the board), prices sent and not agreed, sites with no price, and agreed work still to invoice or be paid.
 */
export function usePipeline(enabled = true) {
    return useQuery({
        queryKey: keys.finance.pipeline(),
        queryFn: async () => (await http.get<Pipeline>("/finance/insights/company/pipeline")).data,
        enabled,
    });
}
