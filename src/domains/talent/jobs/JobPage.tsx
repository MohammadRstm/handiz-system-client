import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { isStatus } from "@/api/errors";
import { loadFailed } from "@/api/queryState";
import NotFound from "@/app/pages/NotFound";
import Panel, { PageHead } from "@/shared/components/Data/Panel";
import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { toast } from "@/shared/components/Feedback/toast";
import Modal from "@/shared/components/Overlays/Modal";
import { fmtDateY } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import ApplicantsTable from "../applicants/ApplicantsTable";
import { useApplications, useDeleteJob, useJob, useJobState, type Job } from "../talentApi";
import { CONTRACT, PORTFOLIO, jobState, placeOf } from "../talentLabels";
import JobEditor from "./JobEditor";

/**
 * One job: the people who applied to it, and what the careers page shows of it. Whoever may manage it writes it,
 * opens it onto the careers page, closes it, or deletes it while nobody has applied.
 */
export default function JobPage() {
    const id = Number(useParams().id);
    const query = useJob(id);
    if (!Number.isInteger(id) || id <= 0 || isStatus(query.error, 404)) return <NotFound />;
    if (loadFailed(query)) return <div className="page"><LoadError error={query.error} retry={() => query.refetch()} what="the job" /></div>;
    if (!query.data) return <div className="page"><SkeletonLines lines={8} /></div>;
    return <JobView job={query.data} />;
}

function JobView({ job }: { job: Job }) {
    const navigate = useNavigate();
    const s = job.summary;
    // whether the caller may change it comes with the list of its applicants
    const canManage = useApplications(s.id).data?.canManage ?? false;
    const state = useJobState(s.id);
    const remove = useDeleteJob(s.id);
    const [editing, setEditing] = useState(false);
    // a link (?edit=1, as Proton opens it) opens the job's form for those who manage it
    const [params, setParams] = useSearchParams();
    const linkedEdit = params.get("edit") === "1" && canManage;
    const closeEditor = () => {
        setEditing(false);
        if (params.has("edit")) {
            params.delete("edit");
            setParams(params, { replace: true });
        }
    };
    const [deleting, setDeleting] = useState(false);
    const shown = jobState(s);
    const mustHaves = job.requirements.filter((r) => r.mustHave);
    const niceToHaves = job.requirements.filter((r) => !r.mustHave);
    const pay = job.payCurrency && (job.payMin != null || job.payMax != null)
        ? `${[job.payMin, job.payMax].filter((v) => v != null).map((v) => v!.toLocaleString()).join(" – ")} ${job.payCurrency} a month${job.payShown ? "" : " (not shown on the careers page)"}`
        : "Not given";

    const change = (to: "open" | "close") => state.mutate(to, {
        onSuccess: () => toast({ text: to === "open" ? "The job is open: it's on the careers page" : "The job is closed: it's off the careers page", icon: "checkCircle" }),
    });

    return (
        <div className="page">
            <PageHead title={s.title} crumbs={<Link className="link" to="/talent/jobs">Jobs</Link>}
                sub={<><span className={shown.badge}>{shown.label}</span> {placeOf(s)} · {CONTRACT[s.contractType]}{s.ownerName ? ` · Hiring: ${s.ownerName}` : ""}</>}
                actions={canManage && (
                    <>
                        {s.applications === 0 && <button className="btn" disabled={remove.isPending} onClick={() => setDeleting(true)}><Icon name="trash" />Delete</button>}
                        <button className="btn" onClick={() => setEditing(true)}><Icon name="edit" />Edit</button>
                        {s.status === "open"
                            ? <button className="btn" disabled={state.isPending} onClick={() => change("close")}><Icon name="lock" />Close</button>
                            : <button className="btn btn-primary" disabled={state.isPending} onClick={() => change("open")}><Icon name="megaphone" />{s.status === "closed" ? "Open again" : "Open"}</button>}
                    </>
                )} />
            {state.error && <p className="err mb" role="alert"><Icon name="alert" /><ErrorMessage error={state.error} /></p>}

            <ApplicantsTable jobId={s.id} jobTitle={s.title} spot="job_applicants" />

            <Panel title="What the careers page shows" className="mt" spot="job_careers_page"
                sub={s.status === "draft" ? "Not shown yet: it's a draft." : s.status === "closed" ? "Not shown: the job is closed." : undefined}>
                <dl className="talent-facts grid g-3" style={{ gap: 12, marginBottom: 14 }}>
                    <div><dt className="muted">Closing day</dt><dd>{s.closesOn ? fmtDateY(s.closesOn) : "None: open until closed"}</dd></div>
                    <div><dt className="muted">Pay</dt><dd>{pay}</dd></div>
                    <div><dt className="muted">Portfolio link</dt><dd>{PORTFOLIO[job.portfolio]}</dd></div>
                    {s.openedAt && <div><dt className="muted">Opened</dt><dd>{fmtDateY(s.openedAt)}</dd></div>}
                    {s.closedAt && <div><dt className="muted">Closed</dt><dd>{fmtDateY(s.closedAt)}</dd></div>}
                </dl>
                <p style={{ whiteSpace: "pre-wrap" }}>{job.description}</p>
                <div className="grid g-2 mt">
                    <div>
                        <div className="label">Must-haves</div>
                        {mustHaves.length ? <ul className="talent-list">{mustHaves.map((r) => <li key={r.id}>{r.text}</li>)}</ul>
                            : <p className="muted">None yet: a job opens with at least one.</p>}
                    </div>
                    <div>
                        <div className="label">Nice to have</div>
                        {niceToHaves.length ? <ul className="talent-list">{niceToHaves.map((r) => <li key={r.id}>{r.text}</li>)}</ul> : <p className="muted">None.</p>}
                    </div>
                </div>
            </Panel>

            {(editing || linkedEdit) && <JobEditor job={job} onClose={closeEditor} />}
            {deleting && (
                <Modal size="sm" title={`Delete ${s.title}?`} onClose={() => setDeleting(false)}
                    foot={
                        <>
                            <div className="grow">{remove.error ? <span className="err" role="alert"><Icon name="alert" /><ErrorMessage error={remove.error} /></span> : null}</div>
                            <button type="button" className="btn" onClick={() => setDeleting(false)}>Cancel</button>
                            <button type="button" className="btn btn-danger" disabled={remove.isPending}
                                onClick={() => remove.mutate(undefined, { onSuccess: () => { toast({ text: "Job deleted", icon: "checkCircle" }); navigate("/talent/jobs"); } })}>
                                <Icon name="trash" />Delete
                            </button>
                        </>
                    }>
                    <p>Nobody has applied to it, so it can be deleted. It can't be undone. A job people applied to is closed instead.</p>
                </Modal>
            )}
        </div>
    );
}
