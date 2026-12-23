import { useState } from "react";
import { Link } from "react-router";
import Panel from "@/shared/components/Data/Panel";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { fmtNumber } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import type { SocialPost } from "../posts/postsApi";
import { AdWhere } from "./AdsTable";
import { AD_STATUS, boostable, fmtAdMoney, GOAL, resultOf, useSocialAds } from "./adsApi";
import { useAskedWindow } from "../useAskedWindow";
import BoostWindow from "./BoostWindow";

/**
 * A published post's boosts (social_ads:manage): each one with what it spent and brought, and Boost for a place that
 * went out on Facebook or Instagram (a post or reel, never a story).
 */
export default function PostBoosts({ post }: { post: SocialPost }) {
    const [boosting, setBoosting] = useState(false);
    const query = useSocialAds({ postId: post.id });
    const targets = boostable(post.targets);
    const data = query.data;
    // ?boost=1 (from Proton) opens the boost window, once the post has a place that can be boosted, as the Boost button does
    const [askedBoost, clearBoost] = useAskedWindow("boost", targets.length > 0 && !!data);
    return (
        <Panel spot="post_boosts" title="Boosts" sub="Ads that show this post to more people, with what each spent and brought in the last 30 days. Ad spend is a company expense."
            tools={targets.length > 0 && data ? <button type="button" className="btn btn-sm btn-primary" onClick={() => setBoosting(true)}><Icon name="trendUp" />Boost</button> : undefined}>
            {query.isError && !data ? <LoadError error={query.error} retry={() => query.refetch()} what="the boosts" />
                : !data ? <SkeletonLines lines={2} />
                    : data.campaigns.length === 0 ? <p className="muted">{targets.length > 0 ? "Not boosted yet." : "Only a Facebook or Instagram post or reel that went out can be boosted."}</p>
                        : (
                            <ul className="post-targets" aria-label="Boosts">
                                {data.campaigns.map((c) => {
                                    const status = AD_STATUS[c.status];
                                    return (
                                        <li key={c.id} className="post-target">
                                            <div className="row wrap" style={{ gap: 8 }}>
                                                <Link className="link" to={`/social/ads/${c.id}`}>{c.name}</Link>
                                                <span className={status.badge}><Icon name={status.icon} />{status.label}</span>
                                            </div>
                                            <div className="muted">
                                                <AdWhere row={c} /> · {GOAL[c.goal].label} · {fmtAdMoney(c.spend, c.currency)} spent · {fmtNumber(resultOf(c))} {GOAL[c.goal].result.toLowerCase()}
                                            </div>
                                            {c.errorMessage && <div className="err"><Icon name="alert" />{c.errorMessage}</div>}
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
            {(boosting || askedBoost) && data && <BoostWindow targets={targets} caps={data.caps} onClose={() => { setBoosting(false); clearBoost(); }} />}
        </Panel>
    );
}
