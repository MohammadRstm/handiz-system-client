import { Link, useLocation, useNavigate, useParams } from "react-router";
import { loadFailed } from "@/api/queryState";
import { P } from "@/app/permissions/codes";
import { usePermissions } from "@/app/permissions/usePermissions";
import SampleData from "@/demo/SampleData";
import { Banner } from "@/shared/components/Data/Bits";
import Panel, { PageHead } from "@/shared/components/Data/Panel";
import Tabs, { type TabItem } from "@/shared/components/Data/Tabs";
import Empty from "@/shared/components/Feedback/Empty";
import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import LoadError from "@/shared/components/Feedback/LoadError";
import Skeleton from "@/shared/components/Feedback/Skeleton";
import DateInput from "@/shared/components/Forms/DateInput";
import { Segmented } from "@/shared/components/Forms/Filters";
import { companyToday, daysBetween, relTime } from "@/shared/format/time";
import { DAYS, linkedDays, sameDays, useLinkedChoice, type Days } from "@/shared/hooks/useLinkedChoice";
import { useOnScreen } from "@/shared/utils/protonScreen";
import { customRange, FIRST_DAY, MAX_DAYS, rangeLabel } from "@/domains/website/analytics/analyticsRange";
import type { PlatformFilter } from "../posts/postRules";
import PlatformChips from "../PlatformChips";
import { useLinksExpire } from "../useLinksExpire";
import { useSocialAudience, useSocialCampaignResults, useSocialContent, useSocialFindings, useSocialOverview, useSocialPaid, useSocialPublishing } from "./analyticsApi";
import AudienceTab from "./AudienceTab";
import CampaignsTab from "./CampaignsTab";
import OutcomesPanel from "./OutcomesPanel";
import ContentTab from "./ContentTab";
import { presetRange, WORKSPACE_PRESETS as PRESETS, type WorkspaceRangeKey as RangeKey } from "./figures";
import OverviewTab from "./OverviewTab";
import PaidTab from "./PaidTab";
import PublishingTab from "./PublishingTab";
import RefreshButton from "./RefreshButton";

type Tab = "overview" | "content" | "audience" | "publishing" | "campaigns" | "paid";

const TABS: TabItem<Tab>[] = [
    { key: "overview", label: "Overview", icon: "overview" },
    { key: "content", label: "Content", icon: "edit" },
    { key: "audience", label: "Audience", icon: "people" },
    { key: "publishing", label: "Publishing", icon: "clock" },
    { key: "campaigns", label: "Campaigns", icon: "flag" },
    { key: "paid", label: "Paid media", icon: "megaphone" },
];

/**
 * The Social media area's Analytics workspace (social_analytics:view): how the company's accounts and posts do on
 * Facebook and Instagram, from the figures Hourline reads once a day. One header (period, platform, freshness,
 * Refresh) serves every tab, and every figure is the API's: the page orders, filters and shows.
 */
export default function SocialAnalyticsPage() {
    const today = companyToday();
    const navigate = useNavigate();
    // the days and the platform the link names stay from one tab to the next
    const { search } = useLocation();
    const asked = useParams().tab;
    // the money is for those who run the ads: nobody else is shown the tab, and its address opens the Overview
    const tabs = usePermissions().has(P.SOCIAL_ADS_MANAGE) ? TABS : TABS.filter((t) => t.key !== "paid");
    const tab: Tab = tabs.find((t) => t.key === asked)?.key ?? "overview";
    const [{ key: rangeKey, custom }, choose] = useLinkedChoice<{ key: RangeKey; custom: Days }>(DAYS, (link) => {
        const linked = linkedDays(link, { maxDays: MAX_DAYS });
        return linked && { key: PRESETS.find((p) => sameDays(presetRange(p.days, today), linked))?.value ?? "custom", custom: linked };
    }, { key: "28d", custom: presetRange(28, today) });
    const setCustom = (picked: Days) => choose({ key: "custom", custom: picked });
    const [platform, setPlatform] = useLinkedChoice<PlatformFilter>(["platform"], (link) => {
        const asked = link.get("platform");
        return asked === "facebook" || asked === "instagram" ? asked : null;
    }, "all");
    const preset = PRESETS.find((p) => p.value === rangeKey);
    const range = preset ? presetRange(preset.days, today) : custom;
    useOnScreen({ tab, ...range });

    const overview = useSocialOverview(range, platform, tab === "overview");
    // asked beside the Overview, never before it: a slow or failed finding doesn't hold the figures back
    const findings = useSocialFindings(range, platform, tab === "overview");
    const content = useSocialContent(range, platform, tab === "content");
    const audience = useSocialAudience(range, platform, tab === "audience");
    const publishing = useSocialPublishing(range, platform, tab === "publishing");
    const campaigns = useSocialCampaignResults(range, platform, tab === "campaigns");
    const paid = useSocialPaid(range, platform, tab === "paid");
    // Paid media answers from the ad account and keeps its own states; while it shows, the posts' figures aren't asked for
    const query = { overview, content, audience, publishing, campaigns, paid: overview }[tab];
    const data = query.data;
    // only the tabs with pictures carry links that expire
    const pictures = tab === "overview" ? overview : tab === "campaigns" ? campaigns : content;
    const imageFailed = useLinksExpire(tab === "overview" || tab === "content" || tab === "campaigns" ? pictures.data?.linksExpireAt : undefined, pictures.refetch);
    const neverRead = data?.configured === true && data.lastReadAt == null;

    // a custom period starts from the one being looked at
    const chooseRange = (key: RangeKey) => choose({ key, custom: key === "custom" ? range : custom });

    const actions = (
        <>
            <Segmented value={rangeKey} onChange={chooseRange} aria-label="Period"
                options={[...PRESETS.map(({ value, label }) => ({ value, label })), { value: "custom" as const, label: "Custom" }]} />
            {rangeKey === "custom" && (
                <div className="row" style={{ gap: 6 }}>
                    <div style={{ width: 142 }}>
                        <DateInput value={custom.from} min={FIRST_DAY} max={today} aria-label="From"
                            onChange={(day) => day && setCustom(customRange(custom, "from", day, today))} />
                    </div>
                    <span className="muted">to</span>
                    <div style={{ width: 142 }}>
                        <DateInput value={custom.to} min={FIRST_DAY} max={today} aria-label="To"
                            onChange={(day) => day && setCustom(customRange(custom, "to", day, today))} />
                    </div>
                </div>
            )}
            {tab !== "paid" && data?.configured && !neverRead && <RefreshButton />}
        </>
    );

    return (
        <div className="page">
            <PageHead title={<>Analytics<SampleData /></>} actions={actions}
                sub="How the company's posts and accounts do. The figures are Facebook's and Instagram's own, read once a day." />

            <Tabs items={tabs} value={tab} onChange={(next) => navigate({ pathname: next === "overview" ? "/social/analytics" : `/social/analytics/${next}`, search })} />

            {tab === "paid" && <PaidTab query={paid} />}

            {tab !== "paid" && data?.configured && data.lastReadAt && (
                <div className="sa-bar">
                    <PlatformChips value={platform} onChange={setPlatform} />
                    <div className="muted analytics-status" aria-live="polite">
                        {rangeLabel(range)} · Figures read {relTime(data.lastReadAt)} · the platforms' own can be 48 hours behind
                        {query.isFetching && " · refreshing"}
                    </div>
                </div>
            )}

            {tab === "paid" ? null : loadFailed(query) ? <Panel><LoadError error={query.error} retry={() => query.refetch()} what="the figures" /></Panel>
                : !data ? <Loading />
                    : !data.configured ? <NotConnected />
                        : neverRead ? (
                            <Panel>
                                <Empty art="time" title="No figures have been read yet"
                                    text="Hourline reads the platforms' figures once a day. Press Refresh to read them now."
                                    action={<RefreshButton />} />
                            </Panel>
                        ) : (
                            <div style={{ opacity: query.isPlaceholderData ? 0.6 : 1 }}>
                                {query.isError && (
                                    <Banner tone="attn" icon="alert" action={<button type="button" className="btn btn-sm" onClick={() => query.refetch()}>Try again</button>}>
                                        <ErrorMessage error={query.error} />
                                    </Banner>
                                )}
                                {tab === "overview" && overview.data && <OverviewTab data={overview.data} findings={findings.data?.findings} days={daysBetween(range.from, range.to) + 1} onImageFailed={imageFailed} />}
                                {tab === "content" && content.data && <ContentTab data={content.data} onImageFailed={imageFailed} />}
                                {tab === "audience" && audience.data && <AudienceTab data={audience.data} />}
                                {tab === "publishing" && publishing.data && <PublishingTab data={publishing.data} />}
                                {tab === "campaigns" && campaigns.data && <CampaignsTab data={campaigns.data} onImageFailed={imageFailed} />}
                                {tab === "campaigns" && campaigns.data && <OutcomesPanel range={range} platform={platform} />}
                            </div>
                        )}
        </div>
    );
}

/** Meta isn't set up on the server yet, so there is nothing to read. Whoever may open Accounts is pointed there. */
function NotConnected() {
    const canOpenAccounts = usePermissions().hasAny(P.SOCIAL_VIEW, P.SOCIAL_MANAGE, P.SOCIAL_PUBLISH);
    return (
        <Panel>
            <Empty art="done" title="Facebook and Instagram aren't connected yet"
                text="Once the connection is set up on the server, the figures of the company's posts and accounts show here."
                action={canOpenAccounts ? <Link className="btn" to="/social/accounts">Open Accounts</Link> : undefined} />
        </Panel>
    );
}

function Loading() {
    return (
        <div className="sa" aria-busy="true" aria-label="Loading">
            <Panel><Skeleton height={120} /></Panel>
            <Panel><Skeleton height={90} /></Panel>
        </div>
    );
}
