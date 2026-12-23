import { useMemo } from "react";
import { P } from "@/app/permissions/codes";
import { usePermissions } from "@/app/permissions/usePermissions";
import Panel from "@/shared/components/Data/Panel";
import Empty from "@/shared/components/Feedback/Empty";
import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { toast } from "@/shared/components/Feedback/toast";
import { relTime } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import { loadFailed } from "@/api/queryState";
import { PlatformLogo } from "../PlatformLogo";
import { useRunSocialMetricChecks, useSocialMetricChecks, type MetricCheck } from "./analyticsApi";
import { figureName, reasonOf } from "./metricNames";

const LEVEL: Record<MetricCheck["level"], string> = {
    instagram_account: "Instagram account",
    instagram_post: "Instagram posts",
    instagram_reel: "Instagram reels",
    instagram_story: "Instagram stories",
    facebook_page: "Facebook Page",
    facebook_post: "Facebook posts",
    facebook_reel: "Facebook reels",
    facebook_story: "Facebook stories",
};

/** The figures of one kind that weren't given for one reason, said once. */
interface Missing { reason: string; detail: string | null; names: string[] }
interface Level { level: MetricCheck["level"]; platform: MetricCheck["platform"]; given: string[]; missing: Missing[]; asked: number; notAsked: string | null }

/** The API lists a level's figures together, so the levels come out in its order. */
function byLevel(metrics: MetricCheck[]): Level[] {
    const levels = new Map<MetricCheck["level"], Level>();
    for (const m of metrics) {
        const level = levels.get(m.level) ?? { level: m.level, platform: m.platform, given: [], missing: [], asked: 0, notAsked: null };
        levels.set(m.level, level);
        if (m.status === "not_asked") {
            level.notAsked ??= m.note ?? "Nothing of this kind went out lately, so there was nothing to ask about.";
            continue;
        }
        level.asked += 1;
        const name = figureName(m.metric);
        if (m.status === "answers") {
            level.given.push(name);
            continue;
        }
        const { reason, detail } = reasonOf(m.status, m.note);
        const group = level.missing.find((g) => g.reason === reason);
        if (group) group.names.push(name);
        else level.missing.push({ reason, detail, names: [name] });
    }
    return [...levels.values()];
}

/**
 * Which figures Facebook and Instagram give the company's accounts, as of the last time they were asked
 * (social_analytics:view), with a button to ask again for whoever also holds social:publish.
 */
export default function MetricChecksPanel() {
    const { has } = usePermissions();
    const canSee = has(P.SOCIAL_ANALYTICS_VIEW);
    const canCheck = has(P.SOCIAL_PUBLISH);
    const query = useSocialMetricChecks(canSee);
    const run = useRunSocialMetricChecks();
    const checks = query.data;
    const levels = useMemo(() => byLevel(checks?.metrics ?? []), [checks?.metrics]);
    if (!canSee || checks?.configured === false) return null;

    return (
        <Panel className="mt" spot="social_platform_data" title="What the platforms give"
            sub={checks?.checkedAt
                ? `Which figures Facebook and Instagram let Hourline read for these accounts. Asked ${relTime(checks.checkedAt)}.`
                : "Which figures Facebook and Instagram let Hourline read for these accounts."}
            tools={canCheck && checks != null && (
                <button className="btn btn-sm" disabled={run.isPending}
                    onClick={() => run.mutate(undefined, { onSuccess: () => toast({ text: "Figures checked", icon: "checkCircle" }) })}>
                    <Icon name="refresh" />{run.isPending ? "Asking…" : "Check figures"}
                </button>
            )}>
            {run.error != null && (
                <div className="err" role="alert" style={{ marginBottom: 10 }}>
                    <Icon name="alert" /><span><ErrorMessage error={run.error} /></span>
                </div>
            )}
            {loadFailed(query) ? <LoadError error={query.error} retry={() => query.refetch()} what="what the platforms give" />
                : !checks ? <SkeletonLines lines={4} />
                    : levels.length === 0 ? (
                        <Empty art="time" title="The platforms haven't been asked yet"
                            text={canCheck
                                ? "Press Check figures to ask Facebook and Instagram which figures they give these accounts. It only reads."
                                : "Someone who can publish needs to check first."} />
                    ) : (
                        <ul className="mc-levels" aria-label="What the platforms give">
                            {levels.map((l) => <LevelCard key={l.level} level={l} />)}
                        </ul>
                    )}
        </Panel>
    );
}

function LevelCard({ level: l }: { level: Level }) {
    const total = l.given.length + l.missing.reduce((n, g) => n + g.names.length, 0);
    const summary = l.asked === 0 ? null
        : l.given.length === total ? { text: `All ${total} given`, badge: "badge badge-active" }
            : l.given.length === 0 ? { text: `None of ${total} given`, badge: "badge badge-hold" }
                : { text: `${l.given.length} of ${total} given`, badge: "badge" };
    return (
        <li className="mc-level" aria-label={LEVEL[l.level]}>
            <div className="mc-head">
                <PlatformLogo platform={l.platform} size={16} />
                <strong>{LEVEL[l.level]}</strong>
                <span className="grow" />
                {summary && <span className={summary.badge}>{summary.text}</span>}
            </div>
            {l.asked === 0 ? <p className="muted mc-note">{l.notAsked}</p> : (
                <>
                    {l.given.length > 0 && (
                        <div className="mc-group">
                            <div className="mc-label"><Icon name="checkCircle" />Given</div>
                            <div className="chips">{l.given.map((n) => <span key={n} className="chip mc-given">{n}</span>)}</div>
                        </div>
                    )}
                    {l.missing.map((g) => (
                        <div key={g.reason} className="mc-group">
                            <div className="mc-label mc-missing"><Icon name="alert" />Not given: {g.reason}</div>
                            {g.detail && <div className="muted mc-detail">The platform's own words: {g.detail}</div>}
                            <div className="chips">{g.names.map((n) => <span key={n} className="chip mc-not">{n}</span>)}</div>
                        </div>
                    ))}
                </>
            )}
        </li>
    );
}
