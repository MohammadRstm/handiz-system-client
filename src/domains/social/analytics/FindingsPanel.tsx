import { useEffect, useState } from "react";
import { Link } from "react-router";
import { P } from "@/app/permissions/codes";
import { usePermissions } from "@/app/permissions/usePermissions";
import Panel from "@/shared/components/Data/Panel";
import Modal from "@/shared/components/Overlays/Modal";
import { cx } from "@/shared/utils/cx";
import { PlatformName } from "../PlatformLogo";
import type { Finding, FindingTone } from "./analyticsApi";
import { CONFIDENCE, FINDING_KIND, FINDING_TONE, posts } from "./figures";

const TONES: FindingTone[] = ["good", "try", "look"];

/** Where a finding sends its reader. Boosting is for those who run the ads; anyone else is shown the post. */
function linkOf(finding: Finding, canBoost: boolean): { to: string; label: string } {
    switch (finding.action) {
        case "open_content": return { to: "/social/analytics/content", label: "See the posts behind it" };
        case "open_publishing": return { to: "/social/analytics/publishing", label: "Open Publishing" };
        case "plan_posts": return { to: "/social/calendar", label: "Plan on the Calendar" };
        case "boost_post": return { to: `/social/posts/${finding.postId}`, label: canBoost ? "Boost it" : "Open the post" };
        default: return { to: `/social/posts/${finding.postId}`, label: "Open the post" };
    }
}

const keyOf = (f: Finding) => `${f.code}-${f.platform}-${f.targetId ?? ""}`;

/** How long each finding stays on the Overview, and how long it takes to fade, in milliseconds. */
export const FINDING_SHOWN_MS = 5000;
const FADE_MS = 400;

/**
 * What the API's rules found worth acting on. The panel shows one finding at a time, going through Going well, Try this
 * and Needs a look in turn and starting again, one every five seconds; it holds still while the pointer or the keyboard
 * is on it, and the dots under it pick one. "Show all" opens the whole list, grouped. Each finding is its headline in
 * the server's words, its figure drawn against what it is compared with, and one link; why it matters and what to do
 * wait behind "Why?". The page writes none of it and ranks none of it.
 */
export default function FindingsPanel({ findings }: { findings: Finding[] }) {
    const canBoost = usePermissions().has(P.SOCIAL_ADS_MANAGE);
    const [all, setAll] = useState(false);
    const [at, setAt] = useState(0);
    const [held, setHeld] = useState(false);
    const [fading, setFading] = useState(false);
    const ordered = TONES.flatMap((tone) => findings.filter((f) => f.tone === tone));
    const count = ordered.length;
    const shown = count > 0 ? ordered[at % count] : undefined;

    useEffect(() => {
        if (count < 2 || held || all) return;
        const fade = setTimeout(() => setFading(true), FINDING_SHOWN_MS - FADE_MS);
        const next = setTimeout(() => { setAt((i) => (i + 1) % count); setFading(false); }, FINDING_SHOWN_MS);
        return () => { clearTimeout(fade); clearTimeout(next); setFading(false); };
    }, [at, count, held, all]);

    const foot = count > 1 ? (
        <div className="sa-findings-foot">
            <div className="sa-dots" role="group" aria-label="Pick a finding">
                {ordered.map((f, i) => (
                    <button key={keyOf(f)} type="button" className={cx("sa-dot", f.tone)} aria-label={`Finding ${i + 1} of ${count}`}
                        aria-current={i === at % count || undefined} onClick={() => setAt(i)} />
                ))}
            </div>
            <button type="button" className="sa-findings-more" onClick={() => setAll(true)}>Show all {count} findings</button>
        </div>
    ) : undefined;

    return (
        <Panel spot="social_findings" title="What the figures say" sub="Worked out by fixed rules from the figures on these tabs." foot={foot}>
            {!shown ? (
                <p className="muted">Nothing stands out yet. A finding needs figures from this period and the one before, or enough posts to compare.</p>
            ) : (
                <div className="sa-finding-now" onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)}
                    onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
                    <section key={keyOf(shown)} className={cx("sa-tone", shown.tone, fading && "fading")} aria-label={FINDING_TONE[shown.tone]}>
                        <h3 className="sa-tone-title">{FINDING_TONE[shown.tone]}</h3>
                        <ul className="sa-findings" aria-label="Findings"><FindingItem finding={shown} canBoost={canBoost} /></ul>
                    </section>
                </div>
            )}
            {all && (
                <Modal size="lg" title="What the figures say" sub="Worked out by fixed rules from the figures on the Analytics tabs." onClose={() => setAll(false)}>
                    <FindingGroups findings={findings} canBoost={canBoost} />
                </Modal>
            )}
        </Panel>
    );
}

function FindingGroups({ findings, canBoost }: { findings: Finding[]; canBoost: boolean }) {
    const groups = TONES.map((tone) => ({ tone, items: findings.filter((f) => f.tone === tone) })).filter((g) => g.items.length > 0);
    return (
        <div className="sa-tones">
            {groups.map(({ tone, items }) => (
                <section key={tone} className={`sa-tone ${tone}`} aria-label={FINDING_TONE[tone]}>
                    <h3 className="sa-tone-title">{FINDING_TONE[tone]}<span>{items.length}</span></h3>
                    <ul className="sa-findings" aria-label={`${FINDING_TONE[tone]}: findings`}>
                        {items.map((f) => <FindingItem key={keyOf(f)} finding={f} canBoost={canBoost} />)}
                    </ul>
                </section>
            ))}
        </div>
    );
}

function FindingItem({ finding: f, canBoost }: { finding: Finding; canBoost: boolean }) {
    const link = linkOf(f, canBoost);
    const most = Math.max(...f.bars.map((b) => b.value), 0);
    return (
        <li className="sa-finding">
            <div className="sa-finding-head">
                <PlatformName platform={f.platform} size={12} />
                <span aria-hidden>·</span>
                <span>{FINDING_KIND[f.kind]}</span>
                {f.confidence && f.sample != null && (
                    <span className={`sa-sure ${f.confidence}`} title={`${posts(f.sample)} behind it. ${CONFIDENCE[f.confidence].hint}`}>{CONFIDENCE[f.confidence].label}</span>
                )}
            </div>
            <h4>{f.what}</h4>
            {f.bars.length > 0 && (
                <dl className="sa-bars">
                    {f.bars.map((b, i) => (
                        <div key={b.label} className={i === 0 ? "this" : undefined}>
                            <dt>{b.label}</dt>
                            <dd>
                                <span className="sa-track" aria-hidden><i style={{ width: `${most > 0 ? Math.max(2, (b.value / most) * 100) : 0}%` }} /></span>
                                <span className="sa-bar-text">{b.text}</span>
                            </dd>
                        </div>
                    ))}
                </dl>
            )}
            <div className="sa-finding-foot">
                <Link className="sa-finding-link" to={link.to}>{link.label} →</Link>
                <details>
                    <summary>Why?</summary>
                    <p>{f.why}</p>
                    <p>{f.do}</p>
                </details>
            </div>
        </li>
    );
}
