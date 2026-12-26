import { useState } from "react";
import { Link } from "react-router";
import type { UseQueryResult } from "@tanstack/react-query";
import { loadFailed } from "@/api/queryState";
import { RankBars } from "@/shared/components/Charts/Bars";
import { Banner } from "@/shared/components/Data/Bits";
import { KpiStrip, type KpiProps } from "@/shared/components/Data/Kpi";
import Panel from "@/shared/components/Data/Panel";
import Empty from "@/shared/components/Feedback/Empty";
import LoadError from "@/shared/components/Feedback/LoadError";
import Skeleton from "@/shared/components/Feedback/Skeleton";
import { Segmented } from "@/shared/components/Forms/Filters";
import Icon from "@/shared/icons/Icon";
import { fmtDate, relTime } from "@/shared/format/time";
import { cx } from "@/shared/utils/cx";
import { rowProps, spotProps } from "@/shared/utils/protonSpot";
import AdsRefreshButton from "../ads/AdsRefreshButton";
import { AD_STATUS, fmtAdMoney, GOAL } from "../ads/adsApi";
import { PLATFORM_NAME } from "../posts/postRules";
import type { AdDimension, BoostedPost, Kpi, Paid, PaidCampaign, PaidGoal } from "./analyticsApi";
import { AD_DIMENSION, adPartName, fmtFigure, fmtPercent, fmtShare, PAID_RESULT } from "./figures";

type Sort = "spend" | "results" | "cost";

/** How a figure moved against the span before. A cost that fell is good news, so its colours are turned round. */
function Moved({ kpi, inverse }: { kpi: Kpi; inverse?: boolean }) {
    const text = fmtPercent(kpi.changePercent);
    if (!text) return <span className="kpi-delta muted">Nothing to compare with yet</span>;
    const change = kpi.changePercent ?? 0;
    const good = inverse ? change < 0 : change > 0;
    return (
        <span className={cx("kpi-delta", change !== 0 && (good ? "up" : "down"))}>
            {change !== 0 && <Icon name={change > 0 ? "trendUp" : "trendDown"} />}
            {text} <span className="muted">vs the days before</span>
        </span>
    );
}

/** The Paid media tab with its own loading, failure and empty states: its figures come from the ad account, not the posts. */
export default function PaidTab({ query }: { query: UseQueryResult<Paid> }) {
    const data = query.data;
    if (loadFailed(query)) return <Panel><LoadError error={query.error} retry={() => query.refetch()} what="the ad figures" /></Panel>;
    if (!data) return <div className="sa" aria-busy="true" aria-label="Loading"><Panel><Skeleton height={120} /></Panel></div>;
    if (data.lastReadAt == null) {
        return (
            <Panel>
                <Empty art="time" title={data.connected ? "The ad account hasn't been read yet" : "The ad account isn't connected yet"}
                    text={data.connected ? "Hourline reads the ad account each day. Press Refresh to read it now." : "Once the ad account is set on the server, what the ads spent and brought shows here."}
                    action={data.connected ? <AdsRefreshButton /> : undefined} />
            </Panel>
        );
    }
    return <div style={{ opacity: query.isPlaceholderData ? 0.6 : 1 }}><Figures data={data} /></div>;
}

function Figures({ data }: { data: Paid }) {
    const money = (amount: number | null | undefined) => fmtAdMoney(amount, data.currency);
    const cap = data.capPerMonth;
    const items: (KpiProps & { key: string })[] = [
        { key: "spend", label: "Spend", value: money(data.spend.value), delta: <Moved kpi={data.spend} /> },
        { key: "impressions", label: "Impressions", value: fmtFigure(data.impressions.value), delta: <Moved kpi={data.impressions} />, hint: "How many times the ads were shown. Reach isn't shown here: Meta counts it by day, and adding days counts people twice." },
        { key: "clicks", label: "Clicks", value: fmtFigure(data.clicks.value), delta: <Moved kpi={data.clicks} /> },
        {
            key: "month", label: "Spent this month", value: money(data.spentThisMonth),
            sub: cap == null ? "No monthly cap is set" : `of a ${money(cap)} cap`,
            hint: "Every campaign's spend this calendar month, whatever period is chosen above.",
        },
    ];
    return (
        <div className="sa">
            <div className="sa-bar">
                <div className="muted analytics-status" aria-live="polite">
                    {fmtDate(data.from)} to {fmtDate(data.to)} · Ad account read {relTime(data.lastReadAt!)} · Meta's own figures, which keep settling for up to 28 days
                </div>
                <div className="row" style={{ gap: 8 }}>
                    <Link className="btn btn-sm" to="/social/ads">Open Ads</Link>
                    {data.connected && <AdsRefreshButton />}
                </div>
            </div>
            {!data.connected && <Banner tone="hold" icon="alert">The ad account isn't connected now, so these are the figures as last read.</Banner>}
            <KpiStrip spot="social_ad_figures" items={items} />
            {data.campaigns.length === 0 ? <Panel><p className="muted">No ad ran in this period.</p></Panel> : (
                <>
                    <section aria-label="By goal" {...spotProps("social_ad_goals")}>
                        <h2 className="sa-title">By goal</h2>
                        <p className="muted sa-note">A goal's result is what it asks for, and its cost is the cost of one of those. Costs of different goals aren't alike: don't set them side by side.</p>
                        <div className="sa-grid">{data.goals.map((g) => <GoalCard key={g.goal} goal={g} money={money} />)}</div>
                    </section>
                    <Campaigns rows={data.campaigns} money={money} />
                    {data.splits.length > 0 && <Splits data={data} money={money} />}
                    {data.boosted.length > 0 && <Boosted rows={data.boosted} money={money} />}
                </>
            )}
        </div>
    );
}

function GoalCard({ goal: g, money }: { goal: PaidGoal; money: (n: number | null | undefined) => string }) {
    const words = PAID_RESULT[g.resultKind];
    return (
        <Panel title={GOAL[g.goal].label} sub={g.campaigns === 1 ? "1 campaign" : `${g.campaigns} campaigns`}>
            <div role="group" aria-label={`Goal ${GOAL[g.goal].label}`}>
                <KpiStrip items={[
                    { key: "spend", label: "Spend", value: money(g.spend.value), delta: <Moved kpi={g.spend} /> },
                    { key: "results", label: words.label, value: fmtFigure(g.results.value), delta: <Moved kpi={g.results} /> },
                    { key: "cost", label: words.cost, value: money(g.costPerResult.value), delta: <Moved kpi={g.costPerResult} inverse />, hint: "A dash means no result yet, which is not a cost of zero." },
                ]} />
            </div>
        </Panel>
    );
}

function Campaigns({ rows, money }: { rows: PaidCampaign[]; money: (n: number | null | undefined) => string }) {
    const [sort, setSort] = useState<Sort>("spend");
    // a campaign with no figure for the order asked goes last; the API's own order (most spent first) breaks ties
    const by = (r: PaidCampaign) => (sort === "results" ? r.results : r.costPerResult);
    const ordered = sort === "spend" ? rows : [...rows].sort((a, b) => {
        const [x, y] = [by(a), by(b)];
        if (x == null || y == null) return (x == null ? 1 : 0) - (y == null ? 1 : 0);
        return sort === "results" ? y - x : x - y;
    });
    return (
        <Panel spot="social_ad_campaigns" title="By campaign" sub="What each campaign spent in this period against what its goal counts."
            tools={<Segmented value={sort} onChange={setSort} aria-label="Order" options={[{ value: "spend", label: "Most spent" }, { value: "results", label: "Most results" }, { value: "cost", label: "Lowest cost" }]} />}>
            <div className="tbl-wrap">
                <table className="tbl tbl-min" aria-label="Ad campaigns">
                    <thead>
                        <tr><th>Campaign</th><th>Goal</th><th>Status</th><th className="r">Spend</th><th className="r">Impressions</th><th className="r">Clicks</th><th className="r">Results</th><th className="r">Cost per result</th></tr>
                    </thead>
                    <tbody>
                        {ordered.map((r) => (
                            <tr key={r.id} {...rowProps("social_ad", r.id)}>
                                <td><Link className="link" to={`/social/ads/${r.id}`}>{r.name}</Link></td>
                                <td className="nowrap">{GOAL[r.goal].label}</td>
                                <td className="nowrap"><span className={AD_STATUS[r.status].badge}>{AD_STATUS[r.status].label}</span></td>
                                <td className="r">{money(r.spend)}</td>
                                <td className="r">{fmtFigure(r.impressions)}</td>
                                <td className="r">{fmtFigure(r.clicks)}</td>
                                <td className="r nowrap">{fmtFigure(r.results)} <span className="muted">{PAID_RESULT[r.resultKind].label.toLowerCase()}</span></td>
                                <td className="r nowrap" title={PAID_RESULT[r.resultKind].cost}>{money(r.costPerResult)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </Panel>
    );
}

function Splits({ data, money }: { data: Paid; money: (n: number | null | undefined) => string }) {
    const [asked, setAsked] = useState<AdDimension>(data.splits[0].dimension);
    const split = data.splits.find((s) => s.dimension === asked) ?? data.splits[0];
    return (
        <Panel spot="social_ad_splits" title="Where and who" sub="Where the money went, the most spent first. Each share is of this split's spend."
            tools={data.splits.length > 1
                ? <Segmented value={split.dimension} onChange={setAsked} aria-label="Split" options={data.splits.map((s) => ({ value: s.dimension, label: AD_DIMENSION[s.dimension] }))} />
                : undefined}>
            <div role="group" aria-label={`Spend by ${AD_DIMENSION[split.dimension].toLowerCase()}`}>
                <RankBars unit="Spend" format={(v) => money(v)}
                    items={split.parts.map((p) => {
                        const name = adPartName(split.dimension, p.key);
                        return {
                            id: p.key, label: name, value: p.spend,
                            node: (
                                <span className="trunc">
                                    {name} <span className="muted">
                                        {p.spendShare != null && `· ${fmtShare(p.spendShare)} `}· {fmtFigure(p.impressions)} impressions{p.results != null && ` · ${fmtFigure(p.results)} results`}
                                    </span>
                                </span>
                            ),
                        };
                    })} />
            </div>
        </Panel>
    );
}

function Boosted({ rows, money }: { rows: BoostedPost[]; money: (n: number | null | undefined) => string }) {
    return (
        <Panel spot="social_boosted_posts" title="Boosted posts" sub="Each post's own reach as last read before its boost began, and now. The reading now includes the people the ad reached, so the difference isn't all the ad's doing.">
            <div className="tbl-wrap">
                <table className="tbl tbl-min" aria-label="Boosted posts">
                    <thead>
                        <tr>
                            <th>Boost</th><th>Where</th><th>Began</th><th className="r">Reach before</th><th className="r">Reach now</th>
                            <th className="r">Interactions before</th><th className="r">Interactions now</th><th className="r">Spend</th><th className="r">Results</th><th className="r">Cost per result</th>
                            <th><span className="sr-only">The post</span></th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((b) => (
                            <tr key={b.campaignId}>
                                <td><Link className="link" to={`/social/ads/${b.campaignId}`}>{b.campaignName}</Link></td>
                                <td className="nowrap">{PLATFORM_NAME[b.platform]}</td>
                                <td className="nowrap">{b.boostStart ? fmtDate(b.boostStart) : "–"}</td>
                                <td className="r" title={b.reachBefore == null ? "The post wasn't read before its boost began" : undefined}>{fmtFigure(b.reachBefore)}</td>
                                <td className="r">{fmtFigure(b.reachNow)}</td>
                                <td className="r">{fmtFigure(b.interactionsBefore)}</td>
                                <td className="r">{fmtFigure(b.interactionsNow)}</td>
                                <td className="r">{money(b.spend)}</td>
                                <td className="r nowrap">{fmtFigure(b.results)} <span className="muted">{PAID_RESULT[b.resultKind].label.toLowerCase()}</span></td>
                                <td className="r nowrap" title={PAID_RESULT[b.resultKind].cost}>{money(b.costPerResult)}</td>
                                <td><Link className="link" to={`/social/posts/${b.postId}`}>Open the post</Link></td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </Panel>
    );
}
