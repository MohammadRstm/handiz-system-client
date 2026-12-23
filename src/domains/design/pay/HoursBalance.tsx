import { useId, useState } from "react";
import type { Schemas } from "@/api/types";
import { fmtDate, fmtH, fmtMonthY } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import { cx } from "@/shared/utils/cx";
import { openerProps, spotProps, type ProtonSpot } from "@/shared/utils/protonSpot";
import { useMyHours } from "../work/workApi";

type Hours = Schemas["MyHoursResponse"];
type LedgerMonth = Schemas["MyLedgerMonthResponse"];

/** A month's standing on the hours its schedule asked for. */
function LedgerStatus({ month: l }: { month: LedgerMonth }) {
    if (l.status === "excused") return <span className="badge">Excused</span>;
    if (l.status === "short") return <span className="hl-flag">Short {fmtH(l.shortMinutes)}</span>;
    if (l.status === "behind") return <span className="hl-behind">{fmtH(l.shortMinutes)} behind</span>;
    return <span className="badge badge-ok">{l.inProgress ? "On track" : "Complete"}</span>;
}

/**
 * Month by month: what was owed, what was worked, what overtime covered (the prototype's UI.HoursBalance).
 * Shown to the employee themself, and to super admins on a profile. It starts folded, showing only this month's
 * standing; its title opens the months.
 */
export function HoursBalance({ hours, self, spot }: { hours: Hours; self: boolean; spot?: ProtonSpot }) {
    const [open, setOpen] = useState(false);
    const bodyId = useId();
    const months = hours.months;
    if (!hours.applies || months.length === 0) return null;
    const cur = months[0];
    const counted = Math.min(cur.insideMinutes + cur.madeUpMinutes + cur.excusedMinutes, cur.expectedMinutes) || 0;
    return (
        <div className={cx("panel mt", !open && "hb-shut")} {...spotProps(spot)}>
            <div className="panel-head">
                <button type="button" className="hb-toggle grow" {...openerProps(open)} aria-controls={bodyId} onClick={() => setOpen((o) => !o)}>
                    <span className="hb-chev"><Icon name="chevronRight" /></span>
                    <span className="hb-text">
                        <span className="panel-title">Hours balance</span>
                        <span className="panel-sub">{self
                            ? "The hours your schedule asks for each month. Overtime first makes up any hours you're short, then counts as overtime."
                            : "Scheduled hours owed each month. Overtime first makes up missed hours, then is paid as overtime."}</span>
                    </span>
                </button>
                {/* folded, this month's standing still shows */}
                {!open && (
                    <div className="hb-glance">
                        <span className="muted">{cur.inProgress ? "This month" : fmtMonthY(cur.month)}</span>
                        <b className="mono">{fmtH(counted)}</b><span className="muted">of {fmtH(cur.expectedMinutes)}</span>
                        <LedgerStatus month={cur} />
                    </div>
                )}
            </div>
            {open && <div className="panel-body" id={bodyId}>
                <div className="hl-now">
                    <div>
                        <span className="u">{cur.inProgress ? "This month so far" : fmtMonthY(cur.month)}</span>
                        {" "}<b className="mono">{fmtH(counted)}</b>
                        {" "}<span className="muted">of {fmtH(cur.expectedMinutes)}</span>
                    </div>
                    <div><LedgerStatus month={cur} /></div>
                    {cur.madeUpMinutes > 0 && <div className="muted">{fmtH(cur.madeUpMinutes)} of overtime counts as normal hours</div>}
                    {cur.inProgress && <div className="muted">{fmtH(cur.expectedFullMonthMinutes)} due over the whole month</div>}
                </div>
                <div className="tbl-wrap mt-s">
                    <table className="tbl tbl-min-sm">
                        <thead>
                            <tr>
                                <th>Month</th><th className="r">Expected</th><th className="r">In hours</th><th className="r">Made up</th>
                                <th className="r">Overtime paid</th><th className="r">Excused</th><th>Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            {months.map((l) => (
                                <tr key={l.month}>
                                    <td className="nowrap"><b>{fmtMonthY(l.month)}</b>{l.inProgress && <div className="muted" style={{ fontSize: 11 }}>so far</div>}</td>
                                    <td className="r mono">{fmtH(l.expectedMinutes)}</td>
                                    <td className="r mono">{fmtH(l.insideMinutes)}</td>
                                    <td className="r mono">{l.madeUpMinutes ? fmtH(l.madeUpMinutes) : "-"}</td>
                                    <td className="r mono ot-text">{l.overtimePaidMinutes ? fmtH(l.overtimePaidMinutes) : "-"}</td>
                                    <td className="r mono" title={[...l.excuses.map((x) => x.note), ...l.timeOff.map((t) => `Time off ${fmtDate(t.firstDay)}–${fmtDate(t.lastDay)} · ${t.days.length} day${t.days.length === 1 ? "" : "s"}`)].join(" · ")}>{l.wholeMonthExcused ? "all" : l.excusedMinutes ? fmtH(l.excusedMinutes) : "-"}</td>
                                    <td><LedgerStatus month={l} /></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>}
        </div>
    );
}

/** The signed-in person's own balance. */
export function MyHoursBalance({ spot }: { spot?: ProtonSpot }) {
    const hours = useMyHours();
    return hours.data ? <HoursBalance hours={hours.data} self spot={spot} /> : null;
}
