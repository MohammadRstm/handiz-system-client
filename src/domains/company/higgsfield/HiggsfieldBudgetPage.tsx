import { useState, type ReactNode } from "react";
import { errorMessage } from "@/api/errors";
import { loadFailed } from "@/api/queryState";
import { KIND_WORDS, jobWords, presetWord, usd } from "@/domains/social/library/makeWords";
import { KpiStrip } from "@/shared/components/Data/Kpi";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { toast } from "@/shared/components/Feedback/toast";
import AmountField from "@/shared/components/Forms/AmountField";
import { FieldError } from "@/shared/components/Forms/Field";
import { fmtDate, fmtDateY, fmtMonthY, fmtNumber } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import { spotProps, type ProtonSpot } from "@/shared/utils/protonSpot";
import { useHiggsfieldBudget, useSetHiggsfieldCap, type HiggsfieldBudget, type HiggsfieldSource } from "./higgsfieldApi";

/** The API's limit on one cap. */
const MAX_CAP = 10_000;

const BY: Record<HiggsfieldSource, string> = {
    by_hand: "By hand",
    proton: "Proton, in a chat",
    plan_run: "Plan with Proton",
};

const RUN_STATUS: Record<string, string> = {
    queued: "Waiting", running: "Planning", done: "Done", failed: "Failed", stopped: "Stopped",
};

const jobs = (n: number) => `${fmtNumber(n)} ${n === 1 ? "job" : "jobs"}`;

/**
 * What Higgsfield spends making videos and pictures for social posts, against the monthly cap that holds every new job,
 * and where it went (super admins: higgsfield_budget:manage). Making media itself is in the social media library.
 */
export default function HiggsfieldBudgetPage() {
    const budget = useHiggsfieldBudget();
    const b = budget.data;

    return (
        <div className="page">
            <div className="page-head">
                <div>
                    <h1 className="page-title">Higgsfield</h1>
                    <div className="page-sub">
                        What making videos and pictures for social posts cost this month{b ? ` (${fmtMonthY(b.month)})` : ""}, against its cap. A job counts
                        from the month it was asked for: its estimate while it is being made, then what it was charged.
                    </div>
                </div>
            </div>

            {loadFailed(budget) ? <div className="panel"><div className="panel-body"><LoadError error={budget.error} retry={() => budget.refetch()} what="Higgsfield's spending" /></div></div> : (
                <>
                    {b && !b.available && (
                        <div className="panel" style={{ marginBottom: 14 }}><div className="panel-body muted">Higgsfield isn't set up on this server: nothing can be made until it is. The cap can still be set.</div></div>
                    )}
                    <KpiStrip loading={!b} items={[
                        { key: "cap", label: "Cap this month", value: b ? usd(b.capUsd) : "", sub: b && <span>{b.cap ? `set by ${b.cap.setBy} on ${fmtDateY(b.cap.setAt)}` : "the server's own cap"}</span> },
                        { key: "used", label: "Used", value: b ? usd(b.usedUsd) : "", sub: b && <span>{b.usedPct}% of the cap</span> },
                        { key: "making", label: "Being made", value: b ? usd(b.makingUsd) : "", sub: b && <span>{b.making.length ? `${jobs(b.making.length)}, estimated` : "nothing right now"}</span> },
                        { key: "left", label: "Left", value: b ? usd(b.remainingUsd) : "", sub: <span>new jobs stop at zero</span> },
                        { key: "jobs", label: "Jobs", value: b ? fmtNumber(b.jobs) : "", sub: b && <span>{b.unsuccessful ? `${fmtNumber(b.unsuccessful)} failed or refused` : "none failed"}</span> },
                    ]} />
                    {!b ? <div className="panel mt"><div className="panel-body"><SkeletonLines lines={6} /></div></div> : <Breakdown budget={b} />}
                </>
            )}
        </div>
    );
}

function Breakdown({ budget: b }: { budget: HiggsfieldBudget }) {
    return (
        <>
            <div className="grid g-8-4 mt">
                <Table title="Being made" spot="higgsfield_making" sub="Jobs still waiting to be sent or being made, at their estimate." empty={b.making.length === 0}
                    emptyText="Nothing is being made right now."
                    head={["What", "Asked by", "How", "Asked", "Estimate"]}
                    rows={b.making.map((m) => [
                        <span key="w"><b>{jobWords(m)}</b> <span className="muted">({presetWord(m.preset).toLowerCase()}{m.durationSeconds ? `, ${m.durationSeconds} s` : ""})</span></span>,
                        m.requestedBy.name, BY[m.by], fmtDate(m.createdAt), usd(m.estimateUsd),
                    ])} />
                <SetCap budget={b} />
            </div>
            <div className="grid g-2 mt">
                <Table title="By kind" empty={b.byKind.length === 0}
                    head={["Kind", "Jobs", "Used"]}
                    rows={b.byKind.map((k) => [KIND_WORDS[k.kind].label, fmtNumber(k.jobs), usd(k.usedUsd)])} />
                <Table title="By hand or by Proton" sub="Proton asks in a chat, on a card the person confirms, or while planning a campaign within the money it was given." empty={b.jobs === 0}
                    head={["Asked", "Jobs", "Used"]}
                    rows={b.bySource.map((s) => [BY[s.by], fmtNumber(s.jobs), usd(s.usedUsd)])} />
            </div>
            <Table title="By person" spot="higgsfield_by_person" className="mt" sub="Whoever asked, Proton's jobs included: it asks on someone's behalf." empty={b.byPerson.length === 0}
                head={["Person", "Jobs", "By Proton", "Used"]}
                rows={b.byPerson.map((p) => [<b key="n">{p.name}</b>, fmtNumber(p.jobs), fmtNumber(p.byProton), usd(p.usedUsd)])} />
            <Table title="Plan with Proton runs" spot="higgsfield_plan_runs" className="mt" sub="Runs that made media this month, with the money each was given for it." empty={b.planRuns.length === 0}
                emptyText="No run made media this month."
                head={["Started", "By", "Days", "Status", "Given", "Used", "Jobs"]}
                rows={b.planRuns.map((r) => [fmtDateY(r.createdAt), r.startedBy.name, `${fmtDate(r.from)} to ${fmtDate(r.to)}`, RUN_STATUS[r.status] ?? r.status, usd(r.limitUsd), usd(r.usedUsd), fmtNumber(r.jobs)])} />
            <Table title="Month by month" spot="higgsfield_months" className="mt" sub="The last 12 months, each against the cap it had." empty={false}
                head={["Month", "Cap", "Used", "Jobs"]}
                rows={b.months.map((m) => [fmtMonthY(m.month), usd(m.capUsd), usd(m.usedUsd), fmtNumber(m.jobs)])} />
            <Table title="Caps set" spot="higgsfield_caps" className="mt" sub="Each applies from its month on. They are kept as they were, never edited." empty={b.caps.length === 0}
                emptyText={`None yet: the server's own cap of ${usd(b.configuredCapUsd)} applies.`}
                head={["Set", "By", "From", "Note", "Cap"]}
                rows={b.caps.map((c) => [fmtDateY(c.setAt), c.setBy, fmtMonthY(c.month), c.note ?? "", usd(c.amountUsd)])} />
        </>
    );
}

function SetCap({ budget }: { budget: HiggsfieldBudget }) {
    const setCap = useSetHiggsfieldCap();
    const [amount, setAmount] = useState<number | null>(null);
    const [note, setNote] = useState("");
    const tooMuch = amount != null && amount > MAX_CAP;
    const valid = amount != null && amount >= 0 && !tooMuch;

    const submit = () => {
        if (!valid || setCap.isPending) return;
        setCap.mutate({ amountUsd: amount, note: note.trim() || null }, {
            onSuccess: (next) => {
                setAmount(null);
                setNote("");
                toast({ text: `The cap is now ${usd(next.capUsd)}`, sub: `${usd(next.remainingUsd)} left this month.`, icon: "checkCircle" });
            },
            onError: (e) => toast({ text: "The cap wasn't changed", sub: errorMessage(e), icon: "alert" }),
        });
    };

    return (
        <div className="panel">
            <div className="panel-head"><div><div className="panel-title">Set the monthly cap</div><div className="panel-sub">From this month on. Jobs already asked for go on.</div></div></div>
            <form className="panel-body stack" onSubmit={(e) => { e.preventDefault(); submit(); }}>
                <div className="field">
                    <label className="label" htmlFor="hf-cap">Cap (USD)</label>
                    <AmountField id="hf-cap" value={amount} currency="USD" currencies={false} onChange={setAmount} />
                    {tooMuch && <FieldError message="Up to $10,000 a month." />}
                    {valid && amount === 0 && <div className="muted">A cap of $0 stops every new job until it is raised.</div>}
                    {valid && amount > 0 && amount < budget.usedUsd && <div className="muted">Below what this month already used ({usd(budget.usedUsd)}): every new job is refused until next month.</div>}
                </div>
                <div className="field">
                    <label className="label" htmlFor="hf-note">Note (optional)</label>
                    <input id="hf-note" className="input" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
                </div>
                <button className="btn btn-primary" type="submit" disabled={!valid || setCap.isPending}><Icon name="check" />Set the cap</button>
                {budget.remainingUsd <= 0 && <div className="muted">The cap is used up: nothing more can be made this month unless it is raised.</div>}
            </form>
        </div>
    );
}

function Table({ title, sub, head, rows, empty, emptyText = "Nothing this month yet.", className, spot }: {
    title: string;
    sub?: string;
    emptyText?: string;
    head: string[];
    rows: ReactNode[][];
    empty: boolean;
    className?: string;
    spot?: ProtonSpot;
}) {
    return (
        <div className={`panel${className ? ` ${className}` : ""}`} {...spotProps(spot)}>
            <div className="panel-head"><div><div className="panel-title">{title}</div>{sub && <div className="panel-sub">{sub}</div>}</div></div>
            {empty ? <p className="muted" style={{ padding: 14 }}>{emptyText}</p> : (
                <div className="tbl-wrap">
                    <table className="tbl tbl-min-sm" aria-label={title}>
                        <thead><tr>{head.map((h, i) => <th key={h} className={i > 0 ? "r" : undefined}>{h}</th>)}</tr></thead>
                        <tbody>
                            {rows.map((row, r) => (
                                <tr key={r}>{row.map((cell, i) => <td key={i} className={i > 0 ? "r mono" : undefined}>{cell}</td>)}</tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}
