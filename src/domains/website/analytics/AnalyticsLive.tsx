import { useState } from "react";
import Columns from "@/shared/components/Charts/Columns";
import Panel from "@/shared/components/Data/Panel";
import LoadError from "@/shared/components/Feedback/LoadError";
import Modal from "@/shared/components/Overlays/Modal";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { fmtNumber, relTime } from "@/shared/format/time";
import { useWebsiteRealtime } from "./analyticsApi";
import { flag, label } from "./analyticsFormat";

/** How many pages being read the card lists; "More details" shows them all. */
const VISIBLE = 3;

/**
 * Who is on the website now: Google's last 30 minutes, a few minutes behind at most, asked again every minute. Kept
 * apart from the period's figures, which Google takes up to two days to count.
 */
export default function AnalyticsLive({ enabled }: { enabled: boolean }) {
    const query = useWebsiteRealtime(enabled);
    const now = query.data;
    const [all, setAll] = useState(false);

    return (
        <Panel
            className="analytics-live" spot="website_live_visitors"
            title={<><span className="live-dot" aria-hidden="true" />Live</>}
            sub={now ? `Last 30 minutes · updated ${relTime(now.retrievedAt)}` : "Last 30 minutes · updates every minute"}
        >
            {!now ? (
                query.isError ? <LoadError error={query.error} what="who is on the website" retry={() => query.refetch()} /> : <SkeletonLines lines={5} />
            ) : (
                <>
                    <div className="hero-val">{fmtNumber(now.visitorsNow)}</div>
                    <div className="muted">{now.visitorsNow === 1 ? "visitor" : "visitors"} in the last 30 minutes</div>
                    <div className="mt-s">
                        <Columns height={90} axisLabels={false} labelEvery={10} labelLast={false} seriesLabel="Visitors" title="Visitors per minute, last 30 minutes"
                            data={now.visitorsPerMinute.map((value, i) => {
                                const ago = 29 - i;
                                return { value, label: ago === 0 ? "now" : `${ago}m`, tip: ago === 0 ? "This minute" : `${ago} minutes ago` };
                            })} />
                    </div>
                    {now.pages.length > 0 && (
                        <div className="mt-s">
                            <div className="label">Being read</div>
                            {/* the top three only, so the card (and the chart beside it) keeps its size; the rest open in a window */}
                            {now.pages.slice(0, VISIBLE).map((p) => (
                                <div key={p.title} className="spread analytics-live-row">
                                    <span className="trunc">{p.title || "Untitled page"}</span>
                                    <span className="mono muted">{fmtNumber(p.views)}</span>
                                </div>
                            ))}
                        </div>
                    )}
                    {now.countries.length > 0 && (
                        <div className="mt-s muted analytics-live-countries">
                            {now.countries.slice(0, 3).map((c) => `${flag(c.code)} ${label(c.name)} ${fmtNumber(c.visitors)}`).join(" · ")}
                        </div>
                    )}
                    {(now.pages.length > VISIBLE || now.countries.length > 3) && (
                        <button type="button" className="btn btn-sm analytics-live-more" onClick={() => setAll(true)}>
                            More details
                        </button>
                    )}
                    {all && (
                        <Modal title="On the website now" sub={`Last 30 minutes · ${fmtNumber(now.visitorsNow)} ${now.visitorsNow === 1 ? "visitor" : "visitors"}`} onClose={() => setAll(false)}
                            foot={<><span className="grow" /><button type="button" className="btn btn-primary" onClick={() => setAll(false)}>Close</button></>}>
                            <div className="analytics-live-list">
                                <div className="label">Being read</div>
                                {now.pages.map((p) => (
                                    <div key={p.title} className="spread analytics-live-row">
                                        <span className="trunc">{p.title || "Untitled page"}</span>
                                        <span className="mono muted">{fmtNumber(p.views)} {p.views === 1 ? "view" : "views"} · {fmtNumber(p.visitors)} {p.visitors === 1 ? "visitor" : "visitors"}</span>
                                    </div>
                                ))}
                                <div className="label mt">Where they are</div>
                                {now.countries.map((c) => (
                                    <div key={c.code} className="spread analytics-live-row">
                                        <span className="trunc"><span aria-hidden="true">{flag(c.code)} </span>{label(c.name)}</span>
                                        <span className="mono muted">{fmtNumber(c.visitors)}</span>
                                    </div>
                                ))}
                            </div>
                        </Modal>
                    )}
                </>
            )}
        </Panel>
    );
}
