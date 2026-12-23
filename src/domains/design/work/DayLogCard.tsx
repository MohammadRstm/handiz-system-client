import { useState } from "react";
import { errorMessage } from "@/api/errors";
import { toast } from "@/shared/components/Feedback/toast";
import MenuButton from "@/shared/components/Overlays/MenuButton";
import Modal from "@/shared/components/Overlays/Modal";
import { tip } from "@/shared/components/Overlays/tip";
import Icon from "@/shared/icons/Icon";
import { fmtDayDateY, fmtDur, fmtRange, formatSettings, relDay } from "@/shared/format/time";
import { clickable } from "@/shared/utils/clickable";
import { spanOn } from "./day";
import EntryActions from "./EntryActions";
import EntryRow, { EntryCommentsModal } from "./EntryRow";
import { openLogWork } from "./logWorkStore";
import { ShortDayHours } from "./MadeUp";
import { useDeleteEntry, useRestoreEntry, type MyShortDay, type WorkEntry } from "./workApi";

/**
 * One day of the person's own work on My work: the day and its total, a ruler of where each entry sat (a click on
 * one opens it), how the day split between projects when there was more than one, then its entries in order. When
 * the day is short of its hours, a bar says how much was made up. While any of its logs can still change, a menu by
 * the total edits the day in Log work or deletes its logs (with Undo).
 */
export default function DayLogCard({ day, entries, short, canLog, onDelete }: {
    day: string;
    entries: WorkEntry[];
    /** The day, when it is short of its hours. */
    short?: MyShortDay;
    canLog: boolean;
    onDelete: (entry: WorkEntry) => void;
}) {
    const [viewing, setViewing] = useState<WorkEntry | null>(null);
    const [confirming, setConfirming] = useState(false);
    const list = [...entries].sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt)));
    const total = list.reduce((sum, e) => sum + e.minutes, 0);
    const projects = byProject(list);
    const single = projects.length === 1 ? projects[0] : null;
    // a click on the ruler opens the entry with its comments, and Edit and Delete while it can still change
    const open = (e: WorkEntry) => { tip.hide(); setViewing(e); };
    const editable = canLog ? list.filter((e) => e.canEdit) : [];

    return (
        <div className="panel day-card">
            <div className="day-card-head">
                <div style={{ minWidth: 0 }}>
                    <h3 className="day-card-title">{relDay(day)}</h3>
                    <div className="day-card-sub">{fmtDayDateY(day)}{single && <> · {single.title}</>}</div>
                </div>
                <div className="row" style={{ gap: 4 }}>
                    <div className="day-card-total mono">{fmtDur(total)}</div>
                    {editable.length > 0 && (
                        <MenuButton icon="dotsV" label="Day actions" align="right" width={200}>
                            {(close) => (
                                <div>
                                    <button className="pop-item" onClick={() => { close(); openLogWork({ date: day, fixedDay: true }); }}><Icon name="edit" />Edit this day</button>
                                    <button className="pop-item" onClick={() => { close(); setConfirming(true); }}><Icon name="trash" />Delete the day's logs</button>
                                </div>
                            )}
                        </MenuButton>
                    )}
                </div>
            </div>

            <TimeRuler day={day} entries={list} onOpen={open} />
            {short && <ShortDayHours day={short} />}

            {!single && (
                <div className="day-split" aria-label="Time by project">
                    {projects.map((p) => (
                        <div key={p.id} className="day-split-row">
                            <i style={{ background: p.tint ?? "var(--accent)" }} />
                            <span className="trunc grow">{p.title}</span>
                            <span className="mono">{fmtDur(p.minutes)}</span>
                            <span className="mono muted">{Math.round((p.minutes / total) * 100)}%</span>
                        </div>
                    ))}
                </div>
            )}

            <div className="day-card-entries">
                {list.map((e) => (
                    <EntryRow key={e.id} entry={e} variant="day" showProject={!single} canAttach
                        right={canLog ? <EntryActions entry={e} onDelete={onDelete} /> : null} />
                ))}
            </div>
            {viewing && (
                <EntryCommentsModal entry={viewing} onClose={() => setViewing(null)}
                    onEdit={canLog && viewing.canEdit ? () => openLogWork({ edit: viewing }) : undefined}
                    onDelete={canLog && viewing.canEdit ? () => onDelete(viewing) : undefined} />
            )}
            {confirming && <DeleteDay day={day} entries={editable} all={editable.length === list.length} onClose={() => setConfirming(false)} />}
        </div>
    );
}

/** Asks before deleting the day's logs (those that can still change), then deletes them with one Undo for all. */
function DeleteDay({ day, entries, all, onClose }: { day: string; entries: WorkEntry[]; all: boolean; onClose: () => void }) {
    const remove = useDeleteEntry();
    const restore = useRestoreEntry();
    const [busy, setBusy] = useState(false);
    const count = entries.length === 1 ? "1 log" : `${entries.length} logs`;

    async function go() {
        setBusy(true);
        const done: WorkEntry[] = [];
        try {
            for (const e of entries) { await remove.mutateAsync(e.id); done.push(e); }
            toast({ text: `${count} deleted`, icon: "trash", actionLabel: "Undo", action: async () => { for (const e of done) await restore.mutateAsync(e.id); } });
        } catch (err) {
            toast({ text: done.length ? `Only ${done.length} of ${entries.length} logs were deleted` : "The logs weren't deleted", sub: errorMessage(err), icon: "alert",
                ...(done.length ? { actionLabel: "Undo", action: async () => { for (const e of done) await restore.mutateAsync(e.id); } } : {}) });
        }
        onClose();
    }

    return (
        <Modal title="Delete the day's logs?" sub={fmtDayDateY(day)} onClose={busy ? () => {} : onClose}
            foot={<><div className="grow" /><button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
                <button className="btn btn-danger" onClick={go} disabled={busy}>{busy ? "Deleting…" : `Delete ${count}`}</button></>}>
            <p style={{ margin: 0 }}>
                {all ? `All ${count} of this day will be deleted (${fmtDur(entries.reduce((t, e) => t + e.minutes, 0))}).`
                    : `The ${count} that can still be changed will be deleted (${fmtDur(entries.reduce((t, e) => t + e.minutes, 0))}); the others stay.`}
                {" "}You can undo it right after.
            </p>
        </Modal>
    );
}

type ProjectTime = { id: number; title: string; tint?: string | null; minutes: number };

/** The day's minutes per project, the most first. */
function byProject(entries: WorkEntry[]): ProjectTime[] {
    const map = new Map<number, ProjectTime>();
    for (const e of entries) {
        const p = map.get(e.project.id) ?? { id: e.project.id, title: e.project.title, tint: e.project.tint, minutes: 0 };
        p.minutes += e.minutes;
        map.set(e.project.id, p);
    }
    return [...map.values()].sort((a, b) => b.minutes - a.minutes);
}

/** The hours the day's work spans (at least eight), with a labelled tick every hour or two and each entry as a block. */
function TimeRuler({ day, entries, onOpen }: { day: string; entries: WorkEntry[]; onOpen: (e: WorkEntry) => void }) {
    const spans = entries.map((e) => ({ entry: e, ...spanOn(e, day) }));
    let lo = Math.floor(Math.min(...spans.map((s) => s.s)) / 60);
    let hi = Math.ceil(Math.max(...spans.map((s) => s.e)) / 60);
    while (hi - lo < 8) { if (hi < 24) hi++; else lo--; }
    const step = hi - lo > 12 ? 3 : hi - lo > 8 ? 2 : 1;
    if (step > 1) lo -= lo % step;
    const width = (hi - lo) * 60;
    const at = (minute: number) => ((minute - lo * 60) / width) * 100;
    const ticks: number[] = [];
    for (let h = lo; h <= hi; h += step) ticks.push(h);
    const h24 = formatSettings().use24HourTime;
    const label = (h: number) => h24 ? `${String(h % 24).padStart(2, "0")}:00` : `${h % 12 || 12} ${h % 24 < 12 ? "AM" : "PM"}`;

    return (
        <div className="time-ruler">
            <div className="time-ruler-scale" aria-hidden="true">
                {ticks.map((h) => <span key={h} style={{ left: `${at(h * 60)}%` }}>{label(h)}</span>)}
            </div>
            <div className="time-ruler-track">
                {ticks.map((h) => <b key={h} style={{ left: `${at(h * 60)}%` }} aria-hidden="true" />)}
                {spans.map(({ entry: e, s, e: end }) => {
                    const w = at(end) - at(s);
                    return (
                        <div key={e.id} className="time-ruler-block" style={{ left: `${at(s)}%`, width: `${w}%`, background: e.project.tint ?? "var(--accent)" }}
                            {...clickable(() => onOpen(e), "button")}
                            aria-label={`${e.description}, ${e.project.title}, ${fmtRange(e.startedAt, e.endedAt)}, ${fmtDur(e.minutes)}. Open it`}
                            onMouseMove={(ev) => tip.show(ev, [{ big: e.description }, { k: "Project", v: e.project.title }, { k: "Time", v: fmtRange(e.startedAt, e.endedAt) }, { k: "Logged", v: fmtDur(e.minutes) }])}
                            onMouseLeave={tip.hide}>
                            {w >= 9 && <span>{fmtDur(e.minutes)}</span>}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
