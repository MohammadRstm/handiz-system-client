import ProtonMarkdown from "@/domains/shared/proton/ProtonMarkdown";
import { useEffect, useRef, useState } from "react";
import { keys, useInvalidate } from "@/api/keys";
import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import { plural } from "@/shared/format/labels";
import Icon from "@/shared/icons/Icon";
import { mediaText, planActive, useCurrentPlanRun, useStopPlanRun, type PlanRun, type PlanRunCampaign } from "./planApi";

const HIDDEN_KEY = "hourline.social.planRun.hidden";

/** The finished run this browser hid, if any. */
function readHidden(): number | null {
    try {
        const raw = localStorage.getItem(HIDDEN_KEY);
        return raw ? Number(raw) : null;
    } catch {
        return null;
    }
}

/** What a finished run did, in one sentence. */
function outcome(run: PlanRun): string {
    const posts = plural(run.postsScheduled, "post");
    const campaigns = plural(run.campaigns.length, "campaign");
    const kept = run.postsScheduled > 0 ? ` The ${posts} it scheduled wait for approval.` : "";
    if (run.status === "done") return `Proton scheduled ${posts} for ${campaigns}. They wait for approval.`;
    if (run.status === "stopped") return `Planning was stopped.${kept}`;
    return `Proton couldn't finish planning.${kept}`;
}

/** A campaign's line in the details: what it got, or why it got nothing. */
function campaignResult(c: PlanRunCampaign): string {
    if (c.status === "failed") return c.error ?? "It failed.";
    if (c.status === "skipped") return c.error ?? "Skipped.";
    if (c.status === "queued" || c.status === "running") return "Not planned.";
    return plural(c.postsScheduled, "post");
}

/**
 * Proton planning the calendar: which campaign it is on while it runs, with a way to stop it, then what it scheduled,
 * until someone hides it. When a run finishes, the calendar and the posts are asked for again so the new posts show.
 */
export default function PlanStrip() {
    const run = useCurrentPlanRun().data;
    const stop = useStopPlanRun();
    const invalidate = useInvalidate();
    const [hidden, setHidden] = useState(readHidden);
    const [details, setDetails] = useState(false);
    const watching = useRef<number | null>(null);

    const active = planActive(run);
    useEffect(() => {
        if (!run) return;
        if (active) watching.current = run.id;
        else if (watching.current === run.id) {
            watching.current = null;
            void invalidate(keys.social.calendar.all, keys.social.posts.all, keys.social.campaigns.all);
        }
    }, [run, active, invalidate]);

    if (!run || (!active && hidden === run.id)) return null;

    function hide(id: number) {
        setHidden(id);
        try {
            localStorage.setItem(HIDDEN_KEY, String(id));
        } catch {
            // private window: this visit only
        }
    }

    if (active) {
        const total = run.campaigns.length;
        const finished = run.campaigns.filter((c) => c.status !== "queued" && c.status !== "running").length;
        const at = Math.max(0, run.campaigns.findIndex((c) => c.status === "running" || c.status === "queued"));
        const now = run.campaigns[at];
        return (
            <section className="post-strip plan-strip" aria-label="Proton's planning" role="status">
                <Icon name="clock" />
                <div className="grow" style={{ display: "grid", gap: 6 }}>
                    <div>Proton is planning — campaign {at + 1} of {total}{now ? `: ${now.name}` : ""}</div>
                    <div className="bar thin" role="progressbar" aria-label="Planning progress" aria-valuemin={0} aria-valuemax={total} aria-valuenow={finished}>
                        <i style={{ width: `${total ? (finished / total) * 100 : 0}%` }} />
                    </div>
                    {stop.error && <span className="err" role="alert"><Icon name="alert" /><ErrorMessage error={stop.error} /></span>}
                </div>
                <button type="button" className="btn btn-sm" disabled={stop.isPending} onClick={() => stop.mutate(run.id)}>
                    <Icon name="stop" />{stop.isPending ? "Stopping…" : "Stop"}
                </button>
            </section>
        );
    }

    return (
        <section className="post-strip plan-strip" aria-label="Proton's planning" style={{ alignItems: "flex-start" }}>
            <Icon name={run.status === "done" ? "checkCircle" : "alert"} />
            <div className="grow" style={{ display: "grid", gap: 4 }}>
                <div>{outcome(run)}</div>
                {details && mediaText(run) && <div className="muted">{mediaText(run)}</div>}
                {details && (
                    <ul className="stack" style={{ gap: 6, listStyle: "none", margin: 0, padding: 0 }} aria-label="Each campaign">
                        {run.campaigns.map((c) => (
                            <li key={c.campaignId}>
                                <strong>{c.name}:</strong> {campaignResult(c)}
                                {c.summary && <div className="muted"><ProtonMarkdown text={c.summary} /></div>}
                            </li>
                        ))}
                    </ul>
                )}
            </div>
            <div className="row wrap" style={{ gap: 6 }}>
                <button type="button" className="btn btn-sm btn-quiet" aria-expanded={details} onClick={() => setDetails(!details)}>Details</button>
                <button type="button" className="btn btn-sm btn-quiet" onClick={() => hide(run.id)}>Hide</button>
            </div>
        </section>
    );
}
