import LineChart from "@/shared/components/Charts/LineChart";
import { KpiStrip, type KpiProps } from "@/shared/components/Data/Kpi";
import Panel from "@/shared/components/Data/Panel";
import Icon from "@/shared/icons/Icon";
import { fmtDate } from "@/shared/format/time";
import { cx } from "@/shared/utils/cx";
import { spotProps } from "@/shared/utils/protonSpot";
import { PLATFORM_NAME } from "../posts/postRules";
import { PlatformName } from "../PlatformLogo";
import type { Finding, Kpi, Overview, PlatformOverview } from "./analyticsApi";
import FindingsPanel from "./FindingsPanel";
import { CONFIDENCE, fmtChange, fmtFigure, fmtPercent, fmtRate, posts } from "./figures";
import PostCardView from "./PostCardView";

/**
 * How are we doing: each account's six figures beside the span before, its followers by day, and the best and weakest
 * post. Facebook and Instagram stand side by side and are never added together: their people overlap.
 */
export default function OverviewTab({ data, findings, days, onImageFailed }: { data: Overview; findings?: Finding[]; days: number; onImageFailed: () => void }) {
    const before = `the ${days} days before`;
    return (
        <div className="sa">
            {data.platforms.length === 0 && <Panel><p className="muted">No account is connected for this choice.</p></Panel>}
            {data.platforms.length > 0 && (
                <div className={cx("sa-platforms", data.platforms.length > 1 && "two")} {...spotProps("social_figures")}>
                    {data.platforms.map((p) => <PlatformBlock key={p.accountId} platform={p} before={before} />)}
                </div>
            )}
            {findings && data.platforms.length > 0 && <FindingsPanel findings={findings} />}
            {(data.best || data.weakest) && (
                <section aria-label="Best and weakest post" {...spotProps("social_best_and_weakest")}>
                    <h2 className="sa-title">Best and weakest post</h2>
                    <p className="muted sa-note">Against what posts of the same format usually reach at the same age. Boosted posts and posts out less than 2 days are left out.</p>
                    <div className="sa-grid">
                        {data.best && <PostCardView card={data.best} title="Best" onImageFailed={onImageFailed} />}
                        {data.weakest && <PostCardView card={data.weakest} title="Weakest" onImageFailed={onImageFailed} />}
                    </div>
                </section>
            )}
        </div>
    );
}

/** How a figure moved against the span before, as the API worked it out; nothing to compare with says so. */
function Moved({ kpi, before, absolute }: { kpi: Kpi; before: string; absolute?: boolean }) {
    const text = absolute ? fmtChange(kpi.change) : fmtPercent(kpi.changePercent);
    if (!text) return <span className="kpi-delta muted">Nothing to compare with yet</span>;
    const change = (absolute ? kpi.change : kpi.changePercent) ?? 0;
    return (
        <span className={cx("kpi-delta", change > 0 && "up", change < 0 && "down")}>
            {change !== 0 && <Icon name={change > 0 ? "trendUp" : "trendDown"} />}
            {text} <span className="muted">vs {before}</span>
        </span>
    );
}

function PlatformBlock({ platform: p, before }: { platform: PlatformOverview; before: string }) {
    const name = PLATFORM_NAME[p.platform];
    const period = p.reachKind === "period";
    const items: (KpiProps & { key: string })[] = [
        { key: "followers", figure: "followers", label: "Followers", value: fmtFigure(p.followers.value), delta: <Moved kpi={p.followers} before={before} absolute /> },
        {
            key: "reach", figure: "reach", label: period ? "Reach" : "Average daily reach", value: fmtFigure(p.reach.value), delta: <Moved kpi={p.reach} before={before} />,
            hint: period
                ? `${name}'s own count of the different people reached over this period.`
                : "The average of the days read. People overlap from one day to the next, so days are never added up.",
        },
        { key: "views", figure: "views", label: "Views", value: fmtFigure(p.views.value), delta: <Moved kpi={p.views} before={before} />, hint: "How many times the account's content was shown or played, added up over the days read." },
        {
            key: "interactions", figure: "interactions", label: "Interactions", value: fmtFigure(p.interactions.value), delta: <Moved kpi={p.interactions} before={before} />,
            hint: "Likes, comments, shares and saves on the posts that went out in this period.",
        },
        {
            key: "rate", figure: "interaction_rate", label: "Interaction rate", value: fmtRate(p.interactionRate.value), delta: <Moved kpi={p.interactionRate} before={before} />,
            sub: p.rateSample > 0 ? <span title={CONFIDENCE[p.rateConfidence].hint}>From {posts(p.rateSample)} · {CONFIDENCE[p.rateConfidence].label}</span> : undefined,
            hint: "Interactions for every hundred people a post reached: the middle post of this period. Hourline's own figure.",
        },
        { key: "posts", figure: "posts", label: "Posts out", value: fmtFigure(p.posts.value), delta: <Moved kpi={p.posts} before={before} absolute /> },
    ];
    const read = p.days.filter((d) => d.followers != null);
    return (
        <section className="sa-platform" role="group" aria-label={`${name} ${p.name}`}>
            <div className="sa-card-head">
                <strong><PlatformName platform={p.platform} size={18} /></strong>
                <span className="muted">{p.name}</span>
            </div>
            <KpiStrip items={items} />
            <Panel title="Growth" sub="Followers on each day they were read, with how they moved and how many posts went out that day.">
                {read.length >= 2 ? (
                    <LineChart height={150} title={`Followers of ${p.name} by day`}
                        series={[{
                            label: "Followers", area: true,
                            points: read.map((d) => ({
                                y: d.followers!, label: fmtDate(d.day),
                                tip: `${fmtDate(d.day)} · ${fmtFigure(d.followers)} followers${d.netFollowers != null ? ` (${fmtChange(d.netFollowers)})` : ""}${d.posts ? ` · ${posts(d.posts)} out` : ""}`,
                            })),
                        }]}
                        tickEvery={Math.max(1, Math.ceil(read.length / 5))} />
                ) : <p className="muted">The chart draws once followers have been read on two days of this period. They are read once a day.</p>}
            </Panel>
        </section>
    );
}
