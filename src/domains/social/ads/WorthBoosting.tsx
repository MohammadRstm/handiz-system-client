import { useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import { usePermissions } from "@/app/permissions/usePermissions";
import { canOpen } from "@/app/routing/routeTable";
import Panel from "@/shared/components/Data/Panel";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { countryName } from "@/shared/format/phone";
import { fmtDateY, fmtNumber } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import { Where } from "../PlatformLogo";
import { useLinksExpire } from "../useLinksExpire";
import { useBoostSuggestions, type AdCaps, type BoostSuggestion, type BoostSuggestions } from "./adsApi";
import BoostWindow from "./BoostWindow";

const pct = (share: number) => `${Math.round(share * 100)}%`;

/**
 * Worth boosting: the published posts the API ranks highest for the company's mark (the kinds of project it mostly
 * gets), with why, and a Boost button that opens the usual Boost window with the countries its clients live in filled
 * in. A suggestion only: nothing is boosted until someone sends the Boost window.
 */
export default function WorthBoosting({ caps }: { caps: AdCaps }) {
    const query = useBoostSuggestions();
    const onImageFailed = useLinksExpire(query.data?.previewsExpireAt, query.refetch);
    const [boosting, setBoosting] = useState<BoostSuggestion | null>(null);
    const data = query.data;

    return (
        <Panel className="boost-suggestions" spot="ads_worth_boosting" title="Worth boosting">
            {query.isError && !data ? <LoadError error={query.error} retry={() => query.refetch()} what="the suggestions" />
                : !data ? <SkeletonLines lines={3} />
                    : (
                        <>
                            <Mark data={data} />
                            {data.posts.length === 0 ? (
                                <p className="muted mt-s">No post to suggest right now. Posts boosted lately, and those less than two days old, are left out.</p>
                            ) : (
                                <ol className="post-list mt-s" aria-label="Posts worth boosting">
                                    {data.posts.map((post) => (
                                        <SuggestionCard key={post.targetId} post={post} onImageFailed={onImageFailed} onBoost={() => setBoosting(post)} />
                                    ))}
                                </ol>
                            )}
                        </>
                    )}
            {boosting && (
                <BoostWindow caps={caps} onClose={() => setBoosting(null)}
                    targets={[{ id: boosting.targetId, platform: boosting.platform, placement: boosting.placement }]}
                    initialPlaces={boosting.countries.map((code) => ({ key: code, name: countryName(code), kind: "country", radiusKm: null }))} />
            )}
        </Panel>
    );
}

/** "Your mark: Villa 48%, Apartment building 22%", with a "!" at the end when some projects couldn't be counted. */
function Mark({ data }: { data: BoostSuggestions }) {
    const inMark = data.mark.filter((t) => t.inMark);
    if (inMark.length === 0) {
        return <p className="muted">No mark yet: give client projects a type, and the kinds of work the company mostly gets show here. <Missing data={data} /></p>;
    }
    return (
        <p>
            <b>Your mark:</b> {inMark.map((t) => `${t.name} ${pct(t.share)}`).join(", ")}
            <span className="muted"> · from {fmtNumber(data.projects)} client {data.projects === 1 ? "project" : "projects"} since {fmtDateY(data.since)}</span>
            {" "}<Missing data={data} />
        </p>
    );
}

/**
 * What the mark couldn't count, as a "!" whose explanation shows on hover or focus (the charts' .tip bubble). Pressing
 * it opens the projects, where a type, an area or a client's country is filled in.
 */
function Missing({ data }: { data: BoostSuggestions }) {
    const permissions = usePermissions();
    const [at, setAt] = useState<{ x: number; y: number } | null>(null);
    const domain = permissions.visibleDomains.find((d) => canOpen(permissions, d, "projects"));
    const total = data.projects;
    const notes: string[] = [];
    if (data.projectsWithoutType > 0) notes.push(`${fmtNumber(data.projectsWithoutType)} of ${fmtNumber(total)} projects have no type`);
    if (data.projectsWithoutArea > 0) notes.push(`${fmtNumber(data.projectsWithoutArea)} have no area`);
    if (data.clientsWithoutCountry > 0) notes.push(`${fmtNumber(data.clientsWithoutCountry)} ${data.clientsWithoutCountry === 1 ? "client has" : "clients have"} no country`);
    if (notes.length === 0) return null;
    const text = `${notes.join(", ")}. Give projects a type to sharpen this.`;
    const show = (el: HTMLElement) => {
        const r = el.getBoundingClientRect();
        setAt({ x: Math.max(8, Math.min(r.left - 8, window.innerWidth - 296)), y: r.bottom + 6 });
    };
    const handlers = {
        onMouseEnter: (e: React.MouseEvent<HTMLElement>) => show(e.currentTarget),
        onMouseLeave: () => setAt(null),
        onFocus: (e: React.FocusEvent<HTMLElement>) => show(e.currentTarget),
        onBlur: () => setAt(null),
    };
    const icon = <Icon name="alert" style={{ display: "inline-block", width: 15, height: 15, verticalAlign: -3 }} />;
    return (
        <>
            {domain ? (
                <Link to={`/${domain}/projects`} className="link" aria-label={`${text} Open the projects`} {...handlers}>{icon}</Link>
            ) : (
                <span tabIndex={0} aria-label={text} {...handlers}>{icon}</span>
            )}
            {at && createPortal(<div role="tooltip" className="tip help-bubble" style={{ left: at.x, top: at.y }}>{text}</div>, document.body)}
        </>
    );
}

/**
 * One suggested post: its picture, where it went, its score, its project and type, the countries suggested for its
 * boost (where clients of its type live), and its reasons behind a Why button.
 */
function SuggestionCard({ post, onImageFailed, onBoost }: { post: BoostSuggestion; onImageFailed: () => void; onBoost: () => void }) {
    const [showWhy, setShowWhy] = useState(false);
    const whyId = `why-${post.targetId}`;
    return (
        <li className="post-row" aria-label={`Suggested post scoring ${post.score} out of 100`} style={{ alignItems: "flex-start" }}>
            <Link className="post-thumb" to={`/social/posts/${post.postId}`} aria-label="Open the post">
                {post.thumbnailUrl ? <img src={post.thumbnailUrl} alt="" loading="lazy" onError={onImageFailed} /> : <Icon name="file" />}
            </Link>
            <span className="post-main">
                <span className="row wrap" style={{ gap: 8 }}>
                    <b className="mono">{post.score}<span className="muted">/100</span></b>
                    <span className="post-meta muted"><Where platform={post.platform} placement={post.placement} /> · {fmtDateY(post.publishedOn)}</span>
                </span>
                <span className="post-text">{post.caption.trim() ? post.caption : <span className="muted">No text</span>}</span>
                {(post.projectTitle || post.countries.length > 0) && (
                    <span className="row wrap" style={{ gap: "6px 16px" }}>
                        {post.projectTitle && <span className="muted">{post.projectTitle}{post.typeName ? ` · ${post.typeName}` : ""}</span>}
                        {post.countries.length > 0 && (
                            <span className="row wrap" style={{ gap: 6 }}>
                                <b style={{ fontSize: 12 }}>Suggested countries</b>
                                <span className="chips" aria-label="Suggested countries">
                                    {post.countries.map((c) => <span key={c} className="chip">{countryName(c)}</span>)}
                                </span>
                            </span>
                        )}
                    </span>
                )}
                {showWhy && post.reasons.length > 0 && (
                    <ul id={whyId} style={{ margin: "6px 0 0", paddingLeft: 18, fontSize: 12 }} aria-label="Why">
                        {post.reasons.map((r) => <li key={r}>{r}</li>)}
                    </ul>
                )}
            </span>
            <span className="row" style={{ gap: 6, flexShrink: 0 }}>
                {post.reasons.length > 0 && (
                    <button type="button" className="btn btn-sm" aria-expanded={showWhy} aria-controls={whyId} onClick={() => setShowWhy((v) => !v)}>
                        <Icon name="info" />Why
                    </button>
                )}
                <button type="button" className="btn btn-sm btn-primary" onClick={onBoost}><Icon name="trendUp" />Boost</button>
            </span>
        </li>
    );
}
