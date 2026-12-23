import { useRef, useState, type KeyboardEvent } from "react";
import { downloadFile } from "@/api/download";
import { errorMessage } from "@/api/errors";
import { loadFailed } from "@/api/queryState";
import Panel from "@/shared/components/Data/Panel";
import { Badge } from "@/shared/components/Data/Pills";
import Empty from "@/shared/components/Feedback/Empty";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { toast } from "@/shared/components/Feedback/toast";
import AutoGrowTextarea from "@/shared/components/Forms/AutoGrowTextarea";
import DateInput from "@/shared/components/Forms/DateInput";
import { FieldError } from "@/shared/components/Forms/Field";
import { Toggle } from "@/shared/components/Forms/Filters";
import { companyToday, fmtDateY, MONTHS_LONG, partsOf } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import { useLinkedParam } from "../projects/useLinkedParam";
import { boaPath, useAddBoaEntry, useBoa, useDeleteBoaEntry, useUpdateBoaEntry, type BoaEntry, type SaveBoaEntry } from "./boaApi";

/*
 * A Design project's BOA tab (boa:manage): the CEO's own dated record for the client, laid out like the sheet it
 * replaces (Date, Receipts, Submissions, Minutes of meetings, Client comments). Rows are typed in place, any row's day
 * can be changed, and a row can be marked outside the agreed scope. Enter goes from field to field and, on Save, saves
 * and opens the next row; Shift+Enter is a new line in a text. The whole BOA, or a period of it, downloads as
 * Excel or as a PDF for the client.
 */

const MAX = 4000;

type Draft = { date: string; receipts: string; submissions: string; minutes: string; clientComments: string; outsideScope: boolean };

const emptyDraft = (): Draft => ({ date: companyToday(), receipts: "", submissions: "", minutes: "", clientComments: "", outsideScope: false });

const draftOf = (e: BoaEntry): Draft => ({
    date: e.date, receipts: e.receipts ?? "", submissions: e.submissions ?? "", minutes: e.minutes ?? "", clientComments: e.clientComments ?? "",
    outsideScope: e.outsideScope,
});

const bodyOf = (d: Draft): SaveBoaEntry => ({
    date: d.date, receipts: d.receipts, submissions: d.submissions, minutes: d.minutes, clientComments: d.clientComments, outsideScope: d.outsideScope,
});

/** What is wrong with a row before it is saved, by field; nothing when it can be saved. */
function problems(d: Draft): Partial<Record<keyof Draft, string>> {
    const found: Partial<Record<keyof Draft, string>> = {};
    if (!d.date) found.date = "Pick the day.";
    if (![d.receipts, d.submissions, d.minutes, d.clientComments].some((t) => t.trim())) {
        found.receipts = "Write at least one of receipts, submissions, minutes or client comments.";
    }
    for (const key of ["receipts", "submissions", "minutes", "clientComments"] as const) {
        if (d[key].trim().length > MAX) found[key] = `Up to ${MAX} characters.`;
    }
    return found;
}

const monthOf = (day: string) => {
    const p = partsOf(day);
    return `${MONTHS_LONG[p.month]} ${p.year}`;
};

export default function BoaTab({ project }: { project: { id: number; title: string } }) {
    const query = useBoa(project.id);
    // ?boa=new opens a new row, ?boa={row} that row's editor (Proton opens them)
    const [mode, setMode] = useLinkedParam("boa");
    const adding = mode === "new";
    const editing = mode != null && mode !== "new" && Number.isInteger(Number(mode)) ? Number(mode) : null;
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const [busy, setBusy] = useState<"pdf" | "xlsx" | null>(null);
    const entries = query.data?.entries ?? [];
    const badPeriod = !!from && !!to && to < from;

    async function download(kind: "pdf" | "xlsx") {
        if (badPeriod) return;
        setBusy(kind);
        try {
            const params = Object.fromEntries(Object.entries({ from, to }).filter(([, v]) => v));
            await downloadFile(`${boaPath(project.id)}/${kind}`, `boa-${project.id}.${kind}`, params);
        } catch (failure) {
            toast({ text: "The download didn't work", sub: errorMessage(failure), icon: "alert" });
        } finally {
            setBusy(null);
        }
    }

    const counts = query.data;
    return (
        <Panel className="mt boa" flush title="BOA"
            sub="The record for the client: what they asked for, what was issued, meetings and their comments, by day. Download it to send."
            tools={
                <div className="row wrap boa-tools">
                    <div className="row boa-period" aria-label="Days to download">
                        <DateInput value={from} onChange={setFrom} aria-label="Download from" placeholder="From" />
                        <span className="muted">to</span>
                        <DateInput value={to} onChange={setTo} min={from || undefined} aria-label="Download to" placeholder="To" />
                    </div>
                    <button className="btn btn-sm" onClick={() => void download("xlsx")} disabled={busy !== null || badPeriod}>
                        <Icon name="download" />{busy === "xlsx" ? "Preparing…" : "Excel"}
                    </button>
                    <button className="btn btn-sm" onClick={() => void download("pdf")} disabled={busy !== null || badPeriod}>
                        <Icon name="pdf" />{busy === "pdf" ? "Preparing…" : "PDF"}
                    </button>
                    <button className="btn btn-primary btn-sm" onClick={() => setMode("new")} disabled={adding}>
                        <Icon name="plus" />Add row
                    </button>
                </div>
            }>
            {badPeriod && <div className="boa-note"><FieldError message="The period ends before it starts." /></div>}
            {counts && entries.length > 0 && (
                <div className="muted boa-counts">
                    {counts.receipts} {counts.receipts === 1 ? "receipt" : "receipts"} · {counts.submissions} {counts.submissions === 1 ? "submission" : "submissions"} ·{" "}
                    {counts.meetings} {counts.meetings === 1 ? "meeting" : "meetings"}{counts.outsideScope > 0 && ` · ${counts.outsideScope} outside the agreed scope`}
                </div>
            )}
            {query.isPending ? <div className="boa-note"><SkeletonLines lines={4} /></div>
                : loadFailed(query) ? <div className="boa-note"><LoadError error={query.error} retry={() => query.refetch()} what="the BOA" /></div>
                    : !entries.length && !adding ? (
                        <Empty art="time" title="Nothing recorded yet"
                            text="Add a row for each day something happened: what the client asked for, what you issued, a meeting or their comments."
                            action={<button className="btn" onClick={() => setMode("new")}><Icon name="plus" />Add the first row</button>} />
                    ) : (
                        <div className="tbl-wrap">
                            <table className="tbl boa-table">
                                <thead>
                                    <tr>
                                        <th className="boa-date">Date</th>
                                        <th>Receipts</th>
                                        <th>Submissions</th>
                                        <th>Minutes of meetings</th>
                                        <th>Client comments</th>
                                        <th className="boa-actions"><span className="sr-only">Actions</span></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {adding && <BoaEditor projectId={project.id} onDone={() => setMode(null)} />}
                                    {entries.map((e, i) => (
                                        <BoaRow key={e.id} projectId={project.id} entry={e} month={i === 0 || monthOf(entries[i - 1].date) !== monthOf(e.date) ? monthOf(e.date) : null}
                                            editing={editing === e.id} onEdit={() => setMode(String(e.id))} onDone={() => setMode(null)} />
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
        </Panel>
    );
}

function BoaRow({ projectId, entry, month, editing, onEdit, onDone }: {
    projectId: number; entry: BoaEntry; month: string | null; editing: boolean; onEdit: () => void; onDone: () => void;
}) {
    const remove = useDeleteBoaEntry(projectId);
    const del = () => {
        if (!window.confirm(`Delete the row of ${fmtDateY(entry.date)}? It can't be brought back.`)) return;
        remove.mutate(entry.id, {
            onSuccess: () => toast({ text: "Row deleted", icon: "trash" }),
            onError: (failure) => toast({ text: "The row wasn't deleted", sub: errorMessage(failure), icon: "alert" }),
        });
    };

    return (
        <>
            {month && <tr className="boa-month"><td colSpan={6}>{month}</td></tr>}
            {editing ? <BoaEditor projectId={projectId} entry={entry} onDone={onDone} /> : (
                <tr className="boa-row" onDoubleClick={onEdit}>
                    <td className="boa-date">
                        <div className="mono">{fmtDateY(entry.date)}</div>
                        {entry.outsideScope && <Badge className="boa-scope">Outside scope</Badge>}
                    </td>
                    <td className="boa-text">{entry.receipts}</td>
                    <td className="boa-text">{entry.submissions}</td>
                    <td className="boa-text">{entry.minutes}</td>
                    <td className="boa-text">{entry.clientComments}</td>
                    <td className="boa-actions">
                        <div className="row" style={{ gap: 4 }}>
                            <button className="icon-btn" onClick={onEdit} aria-label={`Edit the row of ${fmtDateY(entry.date)}`} title="Edit"><Icon name="edit" /></button>
                            <button className="icon-btn" onClick={del} disabled={remove.isPending} aria-label={`Delete the row of ${fmtDateY(entry.date)}`} title="Delete"><Icon name="trash" /></button>
                        </div>
                    </td>
                </tr>
            )}
        </>
    );
}

/**
 * A row typed in place: a new one (no entry) or an existing one, its day included. Enter moves through the date, the
 * four texts and Save (the fields' steps); Enter on Save, or Ctrl+Enter anywhere, saves. A new row saved opens the next
 * one, on the same day.
 */
function BoaEditor({ projectId, entry, onDone }: { projectId: number; entry?: BoaEntry; onDone: () => void }) {
    const add = useAddBoaEntry(projectId);
    const update = useUpdateBoaEntry(projectId);
    const row = useRef<HTMLTableRowElement>(null);
    const [draft, setDraft] = useState<Draft>(() => (entry ? draftOf(entry) : emptyDraft()));
    const [failure, setFailure] = useState<string>();
    const found = problems(draft);
    const saving = add.isPending || update.isPending;
    const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));

    /** Puts the cursor in the field of a step: the date's input, a text, or Save. */
    function focusStep(step: number) {
        const field = row.current?.querySelector<HTMLElement>(`[data-step="${step}"]`);
        (field?.matches("input, textarea, button") ? field : field?.querySelector<HTMLElement>("input"))?.focus();
    }

    function save() {
        if (Object.keys(found).length) return;
        setFailure(undefined);
        const onError = (e: unknown) => setFailure(errorMessage(e));
        if (entry) {
            update.mutate({ id: entry.id, body: bodyOf(draft) }, { onSuccess: () => { toast({ text: "Row saved", icon: "checkCircle" }); onDone(); }, onError });
            return;
        }
        add.mutate(bodyOf(draft), {
            onSuccess: () => {
                toast({ text: "Row added", icon: "checkCircle" });
                setDraft({ ...emptyDraft(), date: draft.date });
                requestAnimationFrame(() => focusStep(0));
            },
            onError,
        });
    }

    function onKeys(e: KeyboardEvent<HTMLTableRowElement>) {
        const target = e.target as HTMLElement;
        if (e.key === "Escape" && target.tagName === "TEXTAREA") return onDone();
        if (e.key !== "Enter" || e.shiftKey || e.altKey) return;
        if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            return save();
        }
        // Save takes Enter as a click; the calendar's year field keeps its own Enter
        if (target.tagName === "BUTTON" || target.classList.contains("cal-year")) return;
        const step = Number(target.closest<HTMLElement>("[data-step]")?.dataset.step);
        if (Number.isNaN(step)) return;
        e.preventDefault();
        focusStep(step + 1);
    }

    const text = (key: "receipts" | "submissions" | "minutes" | "clientComments", label: string, step: number) => (
        <td className="boa-text">
            <AutoGrowTextarea className="textarea" minRows={3} maxRows={14} aria-label={label} value={draft[key]} data-step={step}
                placeholder="Shift+Enter for a new line" onChange={(e) => set(key, e.target.value)} />
            {key !== "receipts" && <FieldError message={found[key]} />}
        </td>
    );

    return (
        <>
        <tr className="boa-row boa-editing" ref={row} onKeyDown={onKeys}>
            <td className="boa-date">
                <div data-step={0}>
                    <DateInput value={draft.date} onChange={(v) => set("date", v)} aria-label="Date" required />
                </div>
                <FieldError message={found.date} />
                <div className="row boa-scope-toggle" style={{ gap: 6 }}>
                    <Toggle checked={draft.outsideScope} onChange={(v) => set("outsideScope", v)} label="Outside the agreed scope" />
                    <span className="muted">Outside scope</span>
                </div>
            </td>
            {text("receipts", "Receipts", 1)}
            {text("submissions", "Submissions", 2)}
            {text("minutes", "Minutes of meetings", 3)}
            {text("clientComments", "Client comments", 4)}
            <td className="boa-actions">
                <div className="stack" style={{ gap: 6 }}>
                    <button className="btn btn-primary btn-sm" data-step={5} onClick={save} disabled={saving || Object.keys(found).length > 0}>{saving ? "Saving…" : "Save"}</button>
                    <button className="btn btn-sm" onClick={onDone} disabled={saving}>Cancel</button>
                </div>
            </td>
        </tr>
        {(found.receipts || failure) && (
            <tr className="boa-row-error"><td colSpan={6}><FieldError message={failure ?? found.receipts} /></td></tr>
        )}
        </>
    );
}
