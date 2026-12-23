import { useState } from "react";
import { Link } from "react-router";
import StackedColumns from "@/shared/components/Charts/StackedColumns";
import Panel from "@/shared/components/Data/Panel";
import { spotProps } from "@/shared/utils/protonSpot";
import { fmtDate, fmtNumber } from "@/shared/format/time";
import { cx } from "@/shared/utils/cx";
import type { CampaignAnalytics, CampaignPerformance } from "./analyticsApi";
import { CONFIDENCE, fmtFigure, fmtRate, fmtTimes, posts } from "./figures";
import PostCardView from "./PostCardView";

const keyOf = (c: CampaignPerformance) => c.campaignId ?? 0;
const nameOf = (c: CampaignPerformance) => c.name ?? "Not in a campaign";

/** How a campaign's middle post did against its usual, or what stands in the way of saying. */
function Against({ campaign: c }: { campaign: CampaignPerformance }) {
    if (c.confidence === "not_enough" || c.medianAgainstUsual == null) {
        return <span className="muted" title={CONFIDENCE.not_enough.hint}>Too few posts to say</span>;
    }
    return (
        <span title={CONFIDENCE[c.confidence].hint}>
            <strong>{fmtTimes(c.medianAgainstUsual)}</strong> the usual <span className="muted">· {posts(c.sample)} · {CONFIDENCE[c.confidence].label}</span>
        </span>
    );
}

/**
 * Which campaigns earned their effort: each content campaign's posts of the period as the API compared them, and one
 * campaign opened with its posts by day and its best post. These are organic figures; the money is on Paid media.
 */
export default function CampaignsTab({ data, onImageFailed }: { data: CampaignAnalytics; onImageFailed: () => void }) {
    const [openId, setOpenId] = useState<number | null>(null);
    const open = data.campaigns.find((c) => keyOf(c) === openId) ?? data.campaigns[0];
    if (data.campaigns.length === 0) return <div className="sa"><Panel><p className="muted">Nothing went out in this period.</p></Panel></div>;
    return (
        <div className="sa">
            <Panel title="Campaigns" sub="The posts that went out in this period, by campaign. Boosted posts and posts out less than 2 days are counted, not compared.">
                <div className="tbl-wrap">
                    <table className="tbl tbl-min" aria-label="Campaigns">
                        <thead>
                            <tr>
                                <th>Campaign</th><th className="r">Posts out</th><th className="r">Boosted</th><th className="r">Median reach</th>
                                <th className="r">Interactions</th><th className="r">Rate</th><th>Against the usual</th>
                            </tr>
                        </thead>
                        <tbody>
                            {data.campaigns.map((c) => (
                                <tr key={keyOf(c)} className={cx(keyOf(c) === keyOf(open) && "selected")}>
                                    <td>
                                        <button type="button" className="link" aria-pressed={keyOf(c) === keyOf(open)} onClick={() => setOpenId(keyOf(c))}>{nameOf(c)}</button>
                                    </td>
                                    <td className="r">{fmtNumber(c.postsOut)}</td>
                                    <td className="r">{fmtNumber(c.boosted)}</td>
                                    <td className="r">{fmtFigure(c.medianReach)}</td>
                                    <td className="r">{fmtFigure(c.interactions)}</td>
                                    <td className="r">{fmtRate(c.interactionRate)}</td>
                                    <td className="nowrap"><Against campaign={c} /></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </Panel>
            <Opened key={keyOf(open)} campaign={open} onImageFailed={onImageFailed} />
        </div>
    );
}

function Opened({ campaign: c, onImageFailed }: { campaign: CampaignPerformance; onImageFailed: () => void }) {
    // one column a posting day; a place with no reading yet adds nothing and is said in the tip
    const days = [...new Set(c.posts.map((p) => p.day))].sort();
    const columns = days.map((day) => {
        const mine = c.posts.filter((p) => p.day === day);
        const read = mine.filter((p) => p.figures?.reach != null);
        const top = read.reduce((most, p) => Math.max(most, p.figures!.reach!), 0);
        return { label: fmtDate(day), values: [top], total: top, tip: `${fmtDate(day)} · ${posts(mine.length)}${read.length === 0 ? " · not read yet" : ` · highest reach ${fmtNumber(top)}`}` };
    });
    return (
        <section className="sa-platform" role="group" aria-label={nameOf(c)} {...spotProps("social_campaign_posts")}>
            <div className="sa-card-head">
                <strong>{nameOf(c)}</strong>
                <span className="muted">
                    {posts(c.postsOut)}{c.firstDay && c.lastDay && ` · ${c.firstDay === c.lastDay ? fmtDate(c.firstDay) : `${fmtDate(c.firstDay)} to ${fmtDate(c.lastDay)}`}`}
                </span>
                {c.campaignId != null && <Link className="btn btn-sm" to={`/social/campaigns/${c.campaignId}`}>Open the campaign</Link>}
            </div>
            <div className="sa-grid">
                <Panel title="Its posts by day" sub="The highest reach among the posts of each day. Reach is never added up: people overlap.">
                    <StackedColumns height={160} title={`Reach of ${nameOf(c)}'s posts by day`} series={[{ label: "Reach", color: "var(--accent)" }]}
                        labelEvery={Math.max(1, Math.ceil(columns.length / 6))} data={columns} />
                </Panel>
                {c.best
                    ? <PostCardView card={c.best} title="Best post" onImageFailed={onImageFailed} />
                    : <Panel title="Best post"><p className="muted">No post of this campaign can be compared yet.</p></Panel>}
            </div>
        </section>
    );
}
