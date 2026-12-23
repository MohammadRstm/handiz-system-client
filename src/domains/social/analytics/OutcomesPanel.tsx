import { Link } from "react-router";
import { loadFailed } from "@/api/queryState";
import Panel from "@/shared/components/Data/Panel";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { fmtNumber, relTime } from "@/shared/format/time";
import type { PlatformFilter } from "../posts/postRules";
import { fmtAdMoney } from "../ads/adsApi";
import { useSocialOutcomes, type OutcomeLine, type Span } from "./analyticsApi";
import { fmtFigure } from "./figures";

const nameOf = (line: OutcomeLine) => (line.bioLink ? "The bio link" : line.name ?? "A removed campaign");

function Row({ line, name, seesRevenue, total }: { line: OutcomeLine; name: React.ReactNode; seesRevenue: boolean; total?: boolean }) {
    const Cell = total ? "th" : "td";
    return (
        <tr>
            <Cell scope={total ? "row" : undefined} style={total ? { textAlign: "left" } : undefined}>{name}</Cell>
            <td className="r">{fmtNumber(line.postsOut)}</td>
            <td className="r">{fmtFigure(line.postReach)}</td>
            <td className="r">{fmtFigure(line.sessions)}</td>
            <td className="r">{fmtFigure(line.contactSends)}</td>
            <td className="r">{fmtNumber(line.enquiries)}</td>
            <td className="r">{fmtNumber(line.clients)}</td>
            {seesRevenue && <td className="r">{line.agreedRevenue == null ? "–" : fmtAdMoney(line.agreedRevenue, "USD")}</td>}
        </tr>
    );
}

/**
 * What the campaigns led to outside the platforms, as the API counted it: each tagged link's posts, website visits,
 * enquiries and clients side by side. Every step comes from a different system, so nothing here divides one by
 * another, and the page says so. The revenue column shows only when the API gave it (financial:view).
 */
export default function OutcomesPanel({ range, platform }: { range: Span; platform: PlatformFilter }) {
    const query = useSocialOutcomes(range, platform);
    const data = query.data;
    return (
        <div className="sa">
            <Panel spot="social_outcomes" title="What it led to"
                sub="Each campaign's tagged links, from its posts to its clients. Every step is counted by a different system, so read them side by side: one step is not a share of the one before.">
                {loadFailed(query) ? <LoadError error={query.error} retry={() => query.refetch()} what="what the campaigns led to" />
                    : !data ? <SkeletonLines lines={4} />
                        : (
                            <>
                                {data.lines.length === 0
                                    ? <p className="muted">No tagged link had a post, a visit or an enquiry in this period. Copy a campaign's <strong>Link to the website</strong>, or the <strong>Link for the bio</strong> on Accounts, and use it wherever a post sends people to the website.</p>
                                    : (
                                        <div className="tbl-wrap">
                                            <table className="tbl tbl-min" aria-label="What the campaigns led to">
                                                <thead>
                                                    <tr>
                                                        <th>Link</th>
                                                        <th className="r">Posts out</th>
                                                        <th className="r" title="The reach of its posts added up: someone who saw two posts is counted twice.">Reach of its posts</th>
                                                        <th className="r" title="Visits by its links, as Google Analytics counts them: only visitors who accepted analytics.">Website visits</th>
                                                        <th className="r" title="How often Google Analytics saw the contact form sent in those visits.">Form sends seen</th>
                                                        <th className="r" title="Messages kept in Enquiries that arrived by its links.">Enquiries</th>
                                                        <th className="r" title="The clients those enquiries became.">Clients</th>
                                                        {data.seesRevenue && <th className="r" title="The agreed revenue of all of those clients' projects, net of TVA: what the clients are worth, not what one post earned.">Their agreed revenue</th>}
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {data.lines.map((line) => (
                                                        <Row key={line.campaignId ?? 0} line={line} seesRevenue={data.seesRevenue}
                                                            name={line.campaignId != null && line.name ? <Link className="link" to={`/social/campaigns/${line.campaignId}`}>{line.name}</Link> : nameOf(line)} />
                                                    ))}
                                                </tbody>
                                                {data.lines.length > 1 && <tfoot><Row line={data.total} name="Total" seesRevenue={data.seesRevenue} total /></tfoot>}
                                            </table>
                                        </div>
                                    )}
                                <ul className="muted sa-note" style={{ margin: "10px 0 0", paddingLeft: 18 }}>
                                    <li>
                                        {data.visitsReadAt
                                            ? `Website visits were read from Google Analytics ${relTime(data.visitsReadAt)}. They are a floor: only visitors who accepted analytics are counted.`
                                            : "Website visits haven't been read from Google Analytics yet, so they show as a dash, not as zero."}
                                    </li>
                                    {data.untracedEnquiries > 0 && (
                                        <li>
                                            {data.untracedEnquiries === 1 ? "1 more enquiry" : `${fmtNumber(data.untracedEnquiries)} more enquiries`} arrived by a link with no tag
                                            {data.untracedClients > 0 && ` (${data.untracedClients === 1 ? "1 became a client" : `${fmtNumber(data.untracedClients)} became clients`})`}.
                                            Where they came from isn't known; they may still have come from social media.
                                        </li>
                                    )}
                                    <li>A link in an Instagram caption can't be tapped, so most Instagram visits arrive by the bio link.</li>
                                    {data.seesRevenue && <li>The revenue is the agreed amount of all of those clients' projects, whenever agreed.</li>}
                                </ul>
                            </>
                        )}
            </Panel>
        </div>
    );
}
