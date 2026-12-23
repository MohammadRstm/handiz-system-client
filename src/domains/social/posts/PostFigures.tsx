import LineChart from "@/shared/components/Charts/LineChart";
import Panel from "@/shared/components/Data/Panel";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { fmtDate, relTime } from "@/shared/format/time";
import { fmtFigure, fmtRate, fmtWatch, FORMAT_NAME, posts } from "../analytics/figures";
import { BoostedMark, StandingChip } from "../analytics/PostCardView";
import { useSocialPostAnalytics, type TargetAnalytics } from "../analytics/analyticsApi";
import { Where } from "../PlatformLogo";
import { whereOf } from "./postRules";

const FIGURES = [
    ["reach", "Reach"], ["views", "Views"], ["likes", "Likes"], ["comments", "Comments"], ["shares", "Shares"], ["saves", "Saves"], ["interactions", "Interactions"],
] as const;

/** What a post's kind adds, in the order shown. Only the ones the platform gave are listed. */
const DETAIL = [
    ["reposts", "Reposts"], ["profileVisits", "Profile visits"], ["follows", "Follows"], ["linkClicks", "Link taps"], ["clicks", "Clicks"],
    ["replies", "Replies"], ["plays", "Plays"], ["navForward", "Taps forward"], ["navBack", "Taps back"], ["navExit", "Exits"], ["navNext", "Next story"],
] as const;

/**
 * How a post that went out did, for each place it went (social_analytics:view): the platform's latest figures, a dash
 * for one it didn't give, and a small chart of interactions by day once a place has been read on more than one day.
 */
export default function PostFigures({ postId }: { postId: number }) {
    const query = useSocialPostAnalytics(postId, true);
    const data = query.data;
    return (
        <Panel spot="post_figures" title="Figures" sub={data?.lastReadAt ? `Read ${relTime(data.lastReadAt)}, from Facebook and Instagram.` : "From Facebook and Instagram, read once a day."}>
            {query.isError && !data ? <LoadError error={query.error} retry={() => query.refetch()} what="the figures" />
                : !data ? <SkeletonLines lines={3} />
                    : data.targets.length === 0 ? <p className="muted">Nothing of this post went out.</p>
                        : (
                            <ul className="post-targets" aria-label="Figures">
                                {data.targets.map((t) => <Target key={t.targetId} target={t} />)}
                            </ul>
                        )}
        </Panel>
    );
}

function Target({ target }: { target: TargetAnalytics }) {
    const where = whereOf(target.platform, target.placement);
    const latest = target.latest;
    const detail = target.detail;
    // the curve is worth showing once either side of it has a figure
    const curve = (target.curve ?? []).some((c) => c.reach != null || c.usualReach != null) ? target.curve! : [];
    return (
        <li className="post-target" role="group" aria-label={`Figures of the ${where}`}>
            <div className="row wrap" style={{ gap: 8 }}>
                <strong><Where platform={target.platform} placement={target.placement} /></strong>
                {target.format && <span className="muted">{FORMAT_NAME[target.format]}</span>}
                {latest && (target.boosted ? <BoostedMark /> : <StandingChip standing={target.standing} againstUsual={target.againstUsual} />)}
            </div>
            {latest ? (
                <dl className="sa-facts" style={{ flexWrap: "wrap" }}>
                    {FIGURES.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{fmtFigure(latest[key])}</dd></div>)}
                    <div><dt>Interaction rate</dt><dd>{fmtRate(target.interactionRate)}</dd></div>
                    {detail && DETAIL.filter(([key]) => detail[key] != null).map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{fmtFigure(detail[key])}</dd></div>)}
                    {detail?.watchMsAvg != null && <div><dt>Average watch time</dt><dd>{fmtWatch(detail.watchMsAvg)}</dd></div>}
                    {detail?.watchMsTotal != null && <div><dt>Total watch time</dt><dd>{fmtWatch(detail.watchMsTotal)}</dd></div>}
                    {detail?.skipRate != null && <div><dt>Skipped early</dt><dd>{fmtRate(detail.skipRate)}</dd></div>}
                </dl>
            ) : <p className="muted">Not read yet</p>}
            {curve.length > 0 && (
                <table className="sa-curve" aria-label={`Reach of the ${where} by age, beside the usual`}>
                    <thead><tr><th>Age</th><th>Its reach</th><th>Usual for its format</th></tr></thead>
                    <tbody>
                        {curve.map((c) => (
                            <tr key={c.ageDays}>
                                <td>Day {c.ageDays}</td>
                                <td>{fmtFigure(c.reach)}</td>
                                <td>{c.usualReach == null ? "–" : `${fmtFigure(c.usualReach)} (${posts(c.usualSample)})`}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
            {target.history.length >= 2 && (
                <LineChart height={110} title={`Interactions of the ${where} by day`}
                    series={[{ label: "Interactions", area: true, points: target.history.map((h) => ({ y: h.figures.interactions, label: fmtDate(h.day), tip: `${fmtDate(h.day)} · ${fmtFigure(h.figures.interactions)}` })) }]}
                    tickEvery={Math.max(1, Math.ceil(target.history.length / 4))} />
            )}
        </li>
    );
}
