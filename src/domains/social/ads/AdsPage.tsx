import { useState } from "react";
import { loadFailed } from "@/api/queryState";
import { Banner } from "@/shared/components/Data/Bits";
import { KpiStrip } from "@/shared/components/Data/Kpi";
import Panel, { PageHead } from "@/shared/components/Data/Panel";
import LoadError from "@/shared/components/Feedback/LoadError";
import Skeleton from "@/shared/components/Feedback/Skeleton";
import DateInput from "@/shared/components/Forms/DateInput";
import { Segmented } from "@/shared/components/Forms/Filters";
import { companyToday, fmtNumber, relTime } from "@/shared/format/time";
import useDebounce from "@/shared/hooks/useDebounce";
import { DAYS, linkedDays, sameDays, useLinkedChoice, type Days } from "@/shared/hooks/useLinkedChoice";
import { useOnScreen } from "@/shared/utils/protonScreen";
import { customRange, FIRST_DAY, MAX_DAYS, rangeLabel } from "@/domains/website/analytics/analyticsRange";
import { PRESETS, presetRange, type RangeKey } from "../analytics/figures";
import AdsRefreshButton from "./AdsRefreshButton";
import AdsTable from "./AdsTable";
import { fmtAdMoney, useSocialAds, type AdGoal, type AdStatus } from "./adsApi";
import CapsPanel from "./CapsPanel";
import WorthBoosting from "./WorthBoosting";

/**
 * The Social media area's Ads page (social_ads:manage): what the company's Facebook and Instagram ads spent and
 * brought in a period, every campaign, and the caps on what boosts may spend. Every figure is Meta's, as the API adds it up.
 */
export default function AdsPage() {
    const today = companyToday();
    const [{ key: rangeKey, custom }, choose] = useLinkedChoice<{ key: RangeKey; custom: Days }>(DAYS, (link) => {
        const linked = linkedDays(link, { maxDays: MAX_DAYS });
        return linked && { key: PRESETS.find((p) => sameDays(presetRange(p.days, today), linked))?.value ?? "custom", custom: linked };
    }, { key: "30d", custom: presetRange(30, today) });
    const setCustom = (picked: Days) => choose({ key: "custom", custom: picked });
    const [goal, setGoal] = useState<AdGoal | "all">("all");
    const [status, setStatus] = useState<AdStatus | "all">("all");
    const [search, setSearch] = useState("");
    const preset = PRESETS.find((p) => p.value === rangeKey);
    const range = preset ? presetRange(preset.days, today) : custom;
    useOnScreen(range);
    const searched = useDebounce({ value: search.trim(), debounceTimeMs: 300 });

    const query = useSocialAds({
        ...range,
        goal: goal === "all" ? undefined : goal,
        status: status === "all" ? undefined : status,
        search: searched || undefined,
    });
    const data = query.data;
    const t = data?.totals;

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
            {data?.connected && <AdsRefreshButton />}
        </>
    );

    return (
        <div className="page">
            <PageHead title="Ads" actions={actions}
                sub="What the company's Facebook and Instagram ads spent and brought. Ad spend is a company expense, never a project's." />

            {data?.lastReadAt && (
                <div className="muted analytics-status" aria-live="polite">
                    {rangeLabel(range)} · Figures read {relTime(data.lastReadAt)}
                    {query.isFetching && " · refreshing"}
                </div>
            )}

            {loadFailed(query) ? <Panel><LoadError error={query.error} retry={() => query.refetch()} what="the ads" /></Panel>
                : !data || !t ? <Loading />
                    : (
                        <div className="sa" style={{ opacity: query.isPlaceholderData ? 0.6 : 1 }}>
                            {!data.connected && (
                                <Banner tone="hold" icon="info">Ads aren't connected yet: the company's Meta ad account isn't set. Figures already read still show.</Banner>
                            )}
                            <KpiStrip spot="ads_figures" items={[
                                { key: "spend", figure: "spend", label: "Spend", value: fmtAdMoney(t.spend, t.currency), hint: "What every campaign spent in the period, as Meta charged it." },
                                { key: "messages", figure: "messages", label: "Messages", value: fmtNumber(t.messages), hint: "Chats people started with the company from an ad." },
                                { key: "leads", figure: "leads", label: "Leads", value: fmtNumber(t.leads), hint: "Instant forms people filled in from an ad." },
                                { key: "reach", figure: "reach", label: "Daily reach, added up", value: fmtNumber(t.reach), hint: "Each day's reach added up, so someone shown an ad on two days counts twice." },
                                { key: "per-message", label: "Cost per message", value: fmtAdMoney(t.costPerMessage, t.currency) },
                                { key: "per-lead", label: "Cost per lead", value: fmtAdMoney(t.costPerLead, t.currency) },
                            ]} />
                            <WorthBoosting caps={data.caps} />
                            <AdsTable rows={data.campaigns} goal={goal} status={status} search={search}
                                onGoal={setGoal} onStatus={setStatus} onSearch={setSearch} />
                            <CapsPanel caps={data.caps} />
                        </div>
                    )}
        </div>
    );
}

function Loading() {
    return (
        <div className="sa" aria-busy="true" aria-label="Loading">
            <Panel><Skeleton height={90} /></Panel>
            <Panel><Skeleton height={160} /></Panel>
        </div>
    );
}
