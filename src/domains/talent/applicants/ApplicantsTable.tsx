import { useState } from "react";
import { useSearchParams } from "react-router";
import { loadFailed } from "@/api/queryState";
import Panel from "@/shared/components/Data/Panel";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { ChipGroup } from "@/shared/components/Forms/Filters";
import { fmtDateY } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import { clickable } from "@/shared/utils/clickable";
import { rowProps, type ProtonSpot } from "@/shared/utils/protonSpot";
import { useApplications, type Application, type ApplicationStatus } from "../talentApi";
import { APPLICATION_STATUS, sourceLabel } from "../talentLabels";
import AddApplicantModal from "./AddApplicantModal";
import ApplicantWindow from "./ApplicantWindow";
import CvWindow from "./CvWindow";

type ApplicantsTableProps = {
    /** The job whose applicants these are; null for the general pool. */
    jobId: number | null;
    jobTitle: string | null;
    spot?: ProtonSpot;
};

/**
 * The people who applied to one job, or to the general pool, newest first: how many are at each step and where they
 * came from, and each one's window. It never ranks anyone: the order is when they applied.
 */
export default function ApplicantsTable({ jobId, jobTitle, spot }: ApplicantsTableProps) {
    const query = useApplications(jobId);
    const data = query.data;
    const [status, setStatus] = useState<ApplicationStatus | "all">("all");
    const [open, setOpen] = useState<number | null>(null);
    const [adding, setAdding] = useState(false);
    // a link (?add=1, as Proton opens it) opens the add form for those who manage hiring
    const [params, setParams] = useSearchParams();
    const linkedAdd = params.get("add") === "1" && data?.canManage === true;
    // ?application=<id> opens that application's window, and with &cv=1 its CV on its own: neither changes anything
    const asked = Number(params.get("application"));
    const linkedOpen = data && Number.isInteger(asked) && asked > 0 ? asked : null;
    const cvOnly = params.get("cv") === "1";
    const closeLinked = () => {
        if (params.has("application") || params.has("cv")) {
            params.delete("application");
            params.delete("cv");
            setParams(params, { replace: true });
        }
    };
    const closeAdd = () => {
        setAdding(false);
        if (params.has("add")) {
            params.delete("add");
            setParams(params, { replace: true });
        }
    };
    const all = data?.applications ?? [];
    const rows = all.filter((a) => status === "all" || a.status === status);
    const count = (s: ApplicationStatus) => all.filter((a) => a.status === s).length;
    // every step anyone is at, and the one chosen even when it has emptied
    const steps = (Object.keys(APPLICATION_STATUS) as ApplicationStatus[]).filter((s) => s === status || count(s) > 0);
    const sources = [...all.reduce((m, a) => m.set(sourceLabel(a.source), (m.get(sourceLabel(a.source)) ?? 0) + 1), new Map<string, number>())]
        .sort((x, y) => y[1] - x[1]);

    return (
        <Panel title="People who applied" spot={spot} sub={data && sources.length > 0 ? `From ${sources.map(([from, n]) => `${from} ${n}`).join(" · ")}` : undefined}
            tools={data?.canManage && <button className="btn btn-sm" onClick={() => setAdding(true)}><Icon name="userPlus" />Add someone</button>}>
            {all.length > 0 && (
                <div className="filters">
                    <ChipGroup value={status} onChange={setStatus} aria-label="Status"
                        options={[{ value: "all" as const, label: "All", count: all.length }, ...steps.map((s) => ({ value: s, label: APPLICATION_STATUS[s].label, count: count(s) }))]} />
                </div>
            )}
            {loadFailed(query) ? <LoadError error={query.error} retry={() => query.refetch()} what="the people who applied" />
                : !data ? <SkeletonLines lines={5} />
                    : rows.length === 0 ? <p className="muted">{status !== "all" ? "Nobody is at this step." : "Nobody has applied yet."}</p>
                        : (
                            <div className="tbl-wrap" style={{ opacity: query.isPlaceholderData ? 0.6 : 1 }}>
                                <table className="tbl tbl-min">
                                    <thead>
                                        <tr><th>Name</th><th>Lives in</th><th>Came through</th><th>Sent</th><th>Status</th></tr>
                                    </thead>
                                    <tbody>
                                        {rows.map((a) => <Row key={a.id} a={a} onOpen={() => setOpen(a.id)} />)}
                                    </tbody>
                                </table>
                            </div>
                        )}
            {open == null && linkedOpen != null && cvOnly && <CvWindow id={linkedOpen} onClose={closeLinked} />}
            {data && (open ?? (cvOnly ? null : linkedOpen)) != null && (
                <ApplicantWindow id={(open ?? linkedOpen)!} canManage={data.canManage} onClose={() => { setOpen(null); closeLinked(); }} onOpen={setOpen} />
            )}
            {(adding || linkedAdd) && <AddApplicantModal jobId={jobId} jobTitle={jobTitle} onClose={closeAdd} onAdded={(created) => setOpen(created.id)} />}
        </Panel>
    );
}

function Row({ a, onOpen }: { a: Application; onOpen: () => void }) {
    const status = APPLICATION_STATUS[a.status];
    return (
        <tr className="click" {...clickable(onOpen)} {...rowProps("talent_application", a.id)}>
            <td>
                {a.name}
                {a.note && <span title="Has a note" aria-label="Has a note"> <Icon name="chat" /></span>}
                <div className="sec" style={{ fontSize: 12 }}>{a.email}</div>
            </td>
            <td>{[a.city, a.country].filter(Boolean).join(", ") || "–"}</td>
            <td className="nowrap">{sourceLabel(a.source)}</td>
            <td className="nowrap">{fmtDateY(a.submittedAt)}</td>
            <td className="nowrap"><span className={status.badge}>{status.label}</span></td>
        </tr>
    );
}
