import { useState } from "react";
import { ProjectTile } from "@/shared/components/Data/Bits";
import Modal from "@/shared/components/Overlays/Modal";
import { fmtDayDate, fmtDayDateY, fmtDur, fmtRange, relDay } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import { clickable } from "@/shared/utils/clickable";
import { cx } from "@/shared/utils/cx";
import EntryModal from "../projects/EntryModal";
import { openLogWork } from "./logWorkStore";
import { shortDayWords } from "./shortDays";
import type { MyShortDay } from "./workApi";

/** A short day's hours as one bar: logged (its break with it), excused, made up in stripes, and what is missing left empty. */
export function HoursBar({ day: d }: { day: MyShortDay }) {
    const part = (minutes: number) => ({ width: `${Math.min(100, (minutes / d.expectedMinutes) * 100)}%` });
    return (
        <div className={cx("hours-bar", d.missingMinutes > 0 && "missing")} aria-hidden="true">
            <i className="logged" style={part(d.workedMinutes + d.breakMinutes)} />
            <i className="excused" style={part(d.excusedMinutes)} />
            <i className="made" style={part(d.madeUpMinutes)} />
        </div>
    );
}

/**
 * A short day on My work: its bar and what became of the missing hours. Made-up hours open the entries that covered them.
 * Only work inside the person's hours counts, so a day with entries says so.
 */
export function ShortDayHours({ day: d, empty }: { day: MyShortDay; empty?: boolean }) {
    const inside = d.workedMinutes ? `${fmtDur(d.workedMinutes)}${d.breakMinutes > 0 ? ` + ${fmtDur(d.breakMinutes)} break` : ""}` : "nothing";
    const [open, setOpen] = useState(false);
    const show = d.madeUpBy.length > 0 ? () => setOpen(true) : undefined;
    return (
        <>
            <div className={cx("day-hours", show && "click")} {...clickable(show, "button")}
                aria-label={show && `${fmtDayDate(d.date)}: ${shortDayWords(d)}. Open the work that made it up`}>
                <HoursBar day={d} />
                <div className="day-hours-text">
                    <span>{empty ? "Nothing logged" : `Inside your hours: ${inside}`} of {fmtDur(d.expectedMinutes)}</span>
                    <ShortDayOutcome day={d} />
                    {show && <Icon name="chevronRight" />}
                </div>
            </div>
            {open && <MadeUpByModal day={d} canLog={false} onClose={() => setOpen(false)} />}
        </>
    );
}

/** What was made up, excused and is still missing, each in its own colour and words. */
export function ShortDayOutcome({ day: d }: { day: MyShortDay }) {
    return (
        <span className="short-day-gap">
            {d.madeUpMinutes > 0 && <span className="made-text"><Icon name="check" />Made up {fmtDur(d.madeUpMinutes)}</span>}
            {d.excusedMinutes > 0 && <span className="muted">Excused {fmtDur(d.excusedMinutes)}</span>}
            {d.missingMinutes > 0 && <span className="missing-text">Missing {fmtDur(d.missingMinutes)}</span>}
        </span>
    );
}

/** A day with nothing logged whose hours were made up by other days: a card of its own among the days of My work. */
export function MadeUpDayCard({ day: d }: { day: MyShortDay }) {
    return (
        <div className="panel day-card">
            <div className="day-card-head">
                <div style={{ minWidth: 0 }}>
                    <h3 className="day-card-title">{relDay(d.date)}</h3>
                    <div className="day-card-sub">{fmtDayDateY(d.date)}</div>
                </div>
            </div>
            <ShortDayHours day={d} empty />
        </div>
    );
}

/**
 * The work whose overtime made a day up: a list to pick an entry from, or the entry itself when there is only one.
 * With logging allowed, the list also opens the day in Log work.
 */
export function MadeUpByModal({ day: d, canLog, onClose }: { day: MyShortDay; canLog: boolean; onClose: () => void }) {
    const only = d.madeUpBy.length === 1 ? d.madeUpBy[0].workEntryId : null;
    const [entryId, setEntryId] = useState(only);
    if (entryId != null) return <EntryModal entryId={entryId} onClose={only != null ? onClose : () => setEntryId(null)} />;

    return (
        <Modal title={`What made up ${fmtDayDate(d.date)}`} sub={shortDayWords(d)} onClose={onClose}
            foot={
                <>
                    <div className="grow" />
                    {canLog && <button className="btn" onClick={() => { onClose(); openLogWork({ date: d.date, fixedDay: true }); }}>Log work on this day</button>}
                    <button className="btn" onClick={onClose}>Close</button>
                </>
            }>
            {d.madeUpBy.map((e) => (
                <div key={e.workEntryId} className={cx("ot-item", e.projectTint && "pc")} style={e.projectTint ? { ["--pc" as string]: e.projectTint } : undefined}
                    {...clickable(() => setEntryId(e.workEntryId), "button")}>
                    <ProjectTile icon={e.projectIcon} tint={e.projectTint} size="sm" />
                    <div className="grow" style={{ minWidth: 0 }}>
                        <div className="trunc">{e.description}</div>
                        <div className="muted" style={{ fontSize: "11.5px" }}>{e.projectTitle} · {fmtDayDate(e.startedAt)} · <span className="mono">{fmtRange(e.startedAt, e.endedAt)}</span></div>
                    </div>
                    <span className="mono nowrap made-text">{fmtDur(e.minutes)}</span>
                </div>
            ))}
        </Modal>
    );
}
