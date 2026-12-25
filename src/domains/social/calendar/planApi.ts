import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { http } from "@/api/http";
import { keys } from "@/api/keys";
import type { Schemas } from "@/api/types";
import { money } from "@/shared/format/money";
import { addDays, daysBetween } from "@/shared/format/time";
import { plural } from "@/shared/format/labels";

export type PlanRunStatus = Schemas["SocialPlanRunStatus"];
export type PlanCampaignStatus = Schemas["SocialPlanCampaignStatus"];
export type PlanRunCampaign = Schemas["SocialPlanRunCampaignResponse"];
/** A run: what it cost (`usd`) is only for super admins (proton_budget:manage), and its media limit is 0 for none. */
export type PlanRun = Schemas["SocialPlanRunResponse"];
/** What a run would take: `usd` only for super admins, `mediaLeftUsd` null while Higgsfield can't be used. */
export type PlanEstimate = Schemas["SocialPlanEstimateResponse"];
/** What starts a run: its campaigns and period are always given. */
export type PlanRunBody = Required<Omit<Schemas["StartSocialPlanRunRequest"], "mediaLimitUsd">> & Pick<Schemas["StartSocialPlanRunRequest"], "mediaLimitUsd">;

const PLAN_RUNS = "/social/plan-runs";

/** The most campaigns one run plans, and the longest period, counting both ends (the API's limits). */
export const PLAN_LIMITS = { campaigns: 10, days: 31 };

export const planActive = (run: PlanRun | null | undefined) => run?.status === "queued" || run?.status === "running";

/** The run going now or the last one that finished; null when there has never been one. Asked again every 4 s while it runs. */
export function useCurrentPlanRun(enabled = true) {
    return useQuery({
        queryKey: keys.social.planRuns.current,
        queryFn: async () => {
            const res = await http.get<PlanRun | "">(`${PLAN_RUNS}/current`);
            return res.status === 204 || !res.data ? null : res.data;
        },
        refetchInterval: (query) => (planActive(query.state.data) ? 4000 : false),
        enabled,
    });
}

/** What planning these campaigns would take: Proton questions (two a campaign with media), and dollars for super admins. */
export function usePlanEstimate(campaignIds: number[], withMedia = false) {
    const ids = [...campaignIds].sort((a, b) => a - b);
    return useQuery({
        queryKey: keys.social.planRuns.estimate(ids, withMedia),
        queryFn: async () => (await http.get<PlanEstimate>(`${PLAN_RUNS}/estimate`, { params: { campaignIds: ids, withMedia } })).data,
        placeholderData: keepPreviousData,
        enabled: ids.length > 0,
    });
}

/** Starts Proton planning the chosen campaigns over a period; the calendar shows the run from then on. */
export function useStartPlanRun() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (body: PlanRunBody) => (await http.post<PlanRun>(PLAN_RUNS, body)).data,
        onSuccess: (run) => queryClient.setQueryData(keys.social.planRuns.current, run),
    });
}

/** Stops a run: the posts it already scheduled stay, waiting for approval. */
export function useStopPlanRun() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (id: number) => (await http.post<PlanRun>(`${PLAN_RUNS}/${id}/stop`)).data,
        onSuccess: (run) => queryClient.setQueryData(keys.social.planRuns.current, run),
    });
}

/** The period a run starts with: tomorrow and the 29 days after it. */
export function defaultPeriod(today: string) {
    const from = addDays(today, 1);
    return { from, to: addDays(from, 29) };
}

/** What is wrong with a period, or null. The API checks the same. */
export function periodProblem(from: string, to: string, today: string): string | null {
    if (!from || !to) return "Choose the start and the end.";
    if (from <= today) return "Start from tomorrow or later.";
    if (to < from) return "The end comes before the start.";
    if (daysBetween(from, to) + 1 > PLAN_LIMITS.days) return `Plan at most ${PLAN_LIMITS.days} days at a time.`;
    return null;
}

export const dollars = (usd: number) => money.exact(usd, "USD", { cents: true, twoDecimals: true });

/** What a run would take, in the reader's terms: dollars for super admins, Proton questions for everyone else. */
export function estimateText(e: PlanEstimate): string {
    const what = plural(e.campaigns, "campaign");
    if (e.usd != null) {
        if (e.basedOnRuns === 0) return `About ${dollars(e.usd)} for ${what} (a first estimate; there are no past runs yet).`;
        const from = e.basedOnRuns === 1 ? "the cost of the last run" : `the median of the last ${e.basedOnRuns} runs`;
        return `Usually about ${dollars(e.usd)} for ${what} (${from}).`;
    }
    return `Uses about ${e.questions} of your Proton questions this month (you have ${e.questionsLeft} left).`;
}

/** Why the money for media can't be given, or null: no more than what is left of the month's cap. The API checks the same. */
export function mediaProblem(limit: number, left: number | null): string | null {
    if (limit <= 0) return null;
    if (left == null) return "Making media with Higgsfield isn't set up here.";
    return limit > left ? `Only ${dollars(left)} of this month's Higgsfield cap is left.` : null;
}

/** What a run's media took, against what it was given: "$0.61 of $5.00 for media". Null for a run given none. */
export const mediaText = (run: PlanRun) =>
    run.mediaLimitUsd > 0 ? `${dollars(run.mediaSpentUsd)} of ${dollars(run.mediaLimitUsd)} spent on media made with Higgsfield.` : null;

/** Whether a run would need more Proton questions than the reader has left (not for super admins, who see dollars). */
export const tooManyQuestions = (e: PlanEstimate) => e.usd == null && e.questions > e.questionsLeft;
