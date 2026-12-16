import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toApiError } from "@/api/errors";
import { http } from "@/api/http";
import { keys } from "@/api/keys";
import type { Schemas } from "@/api/types";
import type { PlatformFilter } from "../posts/postRules";

export type Overview = Schemas["SocialOverviewResponse"];
export type PlatformOverview = Schemas["SocialPlatformOverviewResponse"];
export type Kpi = Schemas["SocialKpiResponse"];
export type Content = Schemas["SocialContentResponse"];
export type FormatPerformance = Schemas["SocialFormatPerformanceResponse"];
export type PillarPerformance = Schemas["SocialPillarPerformanceResponse"];
export type PostCard = Schemas["SocialPostCardResponse"];
export type Standing = Schemas["SocialStanding"];
export type Confidence = Schemas["SocialConfidence"];
export type ItemFormat = Schemas["SocialItemFormat"];
export type Figures = Schemas["SocialFiguresResponse"];
export type PostAnalytics = Schemas["SocialPostAnalyticsResponse"];
export type TargetAnalytics = Schemas["SocialTargetAnalyticsResponse"];
export type RefreshResult = Schemas["SocialAnalyticsRefreshResponse"];
export type MetricChecks = Schemas["SocialMetricChecksResponse"];
export type MetricCheck = Schemas["SocialMetricCheckResponse"];

const ANALYTICS = "/social/analytics";

export type Audience = Schemas["SocialAudienceResponse"];
export type AccountAudience = Schemas["SocialAccountAudienceResponse"];
export type AudienceKind = Schemas["SocialAudience"];
export type Share = Schemas["SocialShareResponse"];
export type Discovery = Schemas["SocialDiscoveryResponse"];
export type Publishing = Schemas["SocialPublishingResponse"];
export type AccountPublishing = Schemas["SocialAccountPublishingResponse"];
export type Slot = Schemas["SocialSlotResponse"];
export type Weekday = Schemas["DayOfWeek"];

export type CampaignAnalytics = Schemas["SocialCampaignAnalyticsResponse"];
export type Outcomes = Schemas["SocialOutcomesResponse"];
export type OutcomeLine = Schemas["SocialOutcomeLineResponse"];
export type CampaignPerformance = Schemas["SocialCampaignPerformanceResponse"];
export type Paid = Schemas["SocialPaidResponse"];
export type PaidGoal = Schemas["SocialPaidGoalResponse"];
export type PaidCampaign = Schemas["SocialPaidCampaignResponse"];
export type PaidSplit = Schemas["SocialPaidSplitResponse"];
export type PaidResult = Schemas["SocialPaidResult"];
export type AdDimension = Schemas["SocialAdDimension"];
export type BoostedPost = Schemas["SocialBoostedPostResponse"];

export type Findings = Schemas["SocialFindingsResponse"];
export type Finding = Schemas["SocialFindingResponse"];
export type FindingTone = Schemas["SocialFindingTone"];
export type FindingKind = Schemas["SocialFindingKind"];
export type FindingAction = Schemas["SocialFindingAction"];

export type Span = { from: string; to: string };

/** The platform asked for: left out for both, which the API sets side by side and never adds together. */
const paramsOf = (range: Span, platform: PlatformFilter) => (platform === "all" ? range : { ...range, platform });

/** The Overview: each account over a span beside the span before it, and the best and weakest post (social_analytics:view). */
export function useSocialOverview(range: Span, platform: PlatformFilter, enabled = true) {
    return useQuery({
        queryKey: keys.social.analytics.overview(range.from, range.to, platform),
        queryFn: async () => (await http.get<Overview>(`${ANALYTICS}/overview`, { params: paramsOf(range, platform) })).data,
        placeholderData: keepPreviousData,
        enabled,
    });
}

/** The Content tab: formats and pillars compared, and each post against its usual (social_analytics:view). */
export function useSocialContent(range: Span, platform: PlatformFilter, enabled = true) {
    return useQuery({
        queryKey: keys.social.analytics.content(range.from, range.to, platform),
        queryFn: async () => (await http.get<Content>(`${ANALYTICS}/content`, { params: paramsOf(range, platform) })).data,
        placeholderData: keepPreviousData,
        enabled,
    });
}

/** The Audience tab: who each account reaches, and followers against non-followers (social_analytics:view). */
export function useSocialAudience(range: Span, platform: PlatformFilter, enabled = true) {
    return useQuery({
        queryKey: keys.social.analytics.audience(range.from, range.to, platform),
        queryFn: async () => (await http.get<Audience>(`${ANALYTICS}/audience`, { params: paramsOf(range, platform) })).data,
        placeholderData: keepPreviousData,
        enabled,
    });
}

/** The Publishing tab: when the company's posts did well and how steadily it posts (social_analytics:view). */
export function useSocialPublishing(range: Span, platform: PlatformFilter, enabled = true) {
    return useQuery({
        queryKey: keys.social.analytics.publishing(range.from, range.to, platform),
        queryFn: async () => (await http.get<Publishing>(`${ANALYTICS}/publishing`, { params: paramsOf(range, platform) })).data,
        placeholderData: keepPreviousData,
        enabled,
    });
}

/** The Overview's findings: what the API's rules found worth acting on (social_analytics:view). */
export function useSocialFindings(range: Span, platform: PlatformFilter, enabled = true) {
    return useQuery({
        queryKey: keys.social.analytics.findings(range.from, range.to, platform),
        queryFn: async () => (await http.get<Findings>(`${ANALYTICS}/findings`, { params: paramsOf(range, platform) })).data,
        placeholderData: keepPreviousData,
        enabled,
    });
}

/** The Campaigns tab: each content campaign's posts of the span against their usual (social_analytics:view). */
export function useSocialCampaignResults(range: Span, platform: PlatformFilter, enabled = true) {
    return useQuery({
        queryKey: keys.social.analytics.campaigns(range.from, range.to, platform),
        queryFn: async () => (await http.get<CampaignAnalytics>(`${ANALYTICS}/campaigns`, { params: paramsOf(range, platform) })).data,
        placeholderData: keepPreviousData,
        enabled,
    });
}

/** What the campaigns led to outside the platforms: visits, enquiries, clients, and revenue when the API gives it. */
export function useSocialOutcomes(range: Span, platform: PlatformFilter) {
    return useQuery({
        queryKey: keys.social.analytics.outcomes(range.from, range.to, platform),
        queryFn: async () => (await http.get<Outcomes>(`${ANALYTICS}/outcomes`, { params: paramsOf(range, platform) })).data,
        placeholderData: keepPreviousData,
    });
}

/** The Paid media tab: what the ad money bought (social_analytics:view with social_ads:manage). */
export function useSocialPaid(range: Span, platform: PlatformFilter, enabled = true) {
    return useQuery({
        queryKey: keys.social.ads.paid(range.from, range.to, platform),
        queryFn: async () => (await http.get<Paid>(`${ANALYTICS}/paid`, { params: paramsOf(range, platform) })).data,
        placeholderData: keepPreviousData,
        enabled,
    });
}

/** One post's figures, for each place that went out (social_analytics:view). Nothing is asked while `enabled` is false. */
export function useSocialPostAnalytics(postId: number, enabled: boolean) {
    return useQuery({
        queryKey: keys.social.analytics.post(postId),
        queryFn: async () => (await http.get<PostAnalytics>(`${ANALYTICS}/posts/${postId}`)).data,
        enabled,
    });
}

/** Reads the figures from the platforms now (social_analytics:view). Every figure on screen is asked for again. */
export function useRefreshSocialAnalytics() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async () => (await http.post<RefreshResult>(`${ANALYTICS}/refresh`)).data,
        onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.social.analytics.all }),
    });
}

/** The figures were read in the last five minutes, and the platforms' own don't move faster. */
export const figuresJustRead = (error: unknown) => toApiError(error).code === "social_figures_just_read";

/** Which figures the platforms give Hourline, as of the last check (social_analytics:view). Nothing is asked while `enabled` is false. */
export function useSocialMetricChecks(enabled: boolean) {
    return useQuery({
        queryKey: keys.social.analytics.metricChecks,
        queryFn: async () => (await http.get<MetricChecks>(`${ANALYTICS}/metric-checks`)).data,
        enabled,
    });
}

/** Asks the platforms for one of each figure now (social:publish); what they did replaces what the page shows. */
export function useRunSocialMetricChecks() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async () => (await http.post<MetricChecks>(`${ANALYTICS}/metric-checks/run`)).data,
        onSuccess: (checked) => queryClient.setQueryData(keys.social.analytics.metricChecks, checked),
    });
}
