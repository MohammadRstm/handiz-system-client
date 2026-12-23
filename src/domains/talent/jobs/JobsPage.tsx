import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { loadFailed } from "@/api/queryState";
import Panel, { PageHead } from "@/shared/components/Data/Panel";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { ChipGroup } from "@/shared/components/Forms/Filters";
import { fmtDateY } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import { clickable } from "@/shared/utils/clickable";
import { rowProps } from "@/shared/utils/protonSpot";
import { useJobs, type JobStatus, type JobSummary } from "../talentApi";
import { CONTRACT, jobState, placeOf } from "../talentLabels";
import JobEditor from "./JobEditor";

const SHOWN: (JobStatus | "all")[] = ["all", "open", "draft", "closed"];
const SHOWN_LABEL: Record<JobStatus | "all", string> = { all: "All", open: "Open", draft: "Drafts", closed: "Closed" };

/**
 * The Talent area's home: every job, newest first, with how many applied and how many are new, and the general
 * pool's counts. Open jobs are on the website's careers page; drafts and closed ones aren't.
 */
export default function JobsPage() {
    const navigate = useNavigate();
    const query = useJobs();
    const data = query.data;
    const [shown, setShown] = useState<JobStatus | "all">("all");
    const [writing, setWriting] = useState(false);
    // a link (?new=1, as Proton opens it) opens the new job's form for those who manage jobs
    const [params, setParams] = useSearchParams();
    const linked = params.get("new") === "1" && data?.canManage === true;
    const closeEditor = () => {
        setWriting(false);
        if (params.has("new")) {
            params.delete("new");
            setParams(params, { replace: true });
        }
    };
    const jobs = data?.jobs.filter((j) => shown === "all" || j.status === shown) ?? [];
    const count = (s: JobStatus | "all") => (s === "all" ? data?.jobs.length : data?.jobs.filter((j) => j.status === s).length);

    return (
        <div className="page">
            <PageHead title="Jobs" sub="The company's job openings. Open ones are on the website's careers page, where anyone can apply."
                actions={data?.canManage && <button className="btn btn-primary" onClick={() => setWriting(true)}><Icon name="plus" />New job</button>} />
            {data && (
                <Link to="/talent/applicants" className="panel row click" style={{ gap: 12, padding: "12px 16px", marginBottom: 14 }}>
                    <Icon name="userPlus" />
                    <span className="grow">
                        <b>General applications</b>
                        <span className="sec"> · People who'd like to work with the company, with no job in mind</span>
                    </span>
                    <span className="nowrap">{data.generalApplications}</span>
                    {data.newGeneralApplications > 0 && <span className="badge badge-new">{data.newGeneralApplications} new</span>}
                    <Icon name="chevronRight" />
                </Link>
            )}
            <Panel spot="jobs_list">
                <div className="filters">
                    <ChipGroup value={shown} onChange={setShown} aria-label="Status"
                        options={SHOWN.map((s) => ({ value: s, label: SHOWN_LABEL[s], count: count(s) }))} />
                </div>
                {loadFailed(query) ? <LoadError error={query.error} retry={() => query.refetch()} what="the jobs" />
                    : !data ? <SkeletonLines lines={5} />
                        : jobs.length === 0 ? <p className="muted">{shown !== "all" ? "No job here." : data.canManage ? "No jobs yet. Write one with New job." : "No jobs yet."}</p>
                            : (
                                <div className="tbl-wrap">
                                    <table className="tbl tbl-min">
                                        <thead>
                                            <tr><th>Job</th><th>Status</th><th>Applied</th><th>Closes</th><th>Hiring</th></tr>
                                        </thead>
                                        <tbody>
                                            {jobs.map((job) => <Row key={job.id} job={job} onOpen={() => navigate(`/talent/jobs/${job.id}`)} />)}
                                        </tbody>
                                    </table>
                                </div>
                            )}
            </Panel>
            {(writing || linked) && <JobEditor onClose={closeEditor} onSaved={(job) => navigate(`/talent/jobs/${job.summary.id}`)} />}
        </div>
    );
}

function Row({ job, onOpen }: { job: JobSummary; onOpen: () => void }) {
    const state = jobState(job);
    return (
        <tr className="click" {...clickable(onOpen)} {...rowProps("talent_job", job.id)}>
            <td>
                <div style={{ fontWeight: 600 }}>{job.title}</div>
                <div className="sec" style={{ fontSize: 12 }}>{placeOf(job)} · {CONTRACT[job.contractType]}</div>
            </td>
            <td className="nowrap"><span className={state.badge}>{state.label}</span></td>
            <td className="nowrap">
                {job.applications}
                {job.newApplications > 0 && <> <span className="badge badge-new">{job.newApplications} new</span></>}
            </td>
            <td className="nowrap">{job.closesOn ? fmtDateY(job.closesOn) : "–"}</td>
            <td>{job.ownerName ?? "–"}</td>
        </tr>
    );
}
