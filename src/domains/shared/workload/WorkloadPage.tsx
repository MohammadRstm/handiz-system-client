import { Fragment, useState } from "react";
import { Link } from "react-router";
import { loadFailed } from "@/api/queryState";
import { useDomain } from "@/app/routing/domainContext";
import { useTeams } from "@/domains/design/people/peopleWorkApi";
import { BasisNote } from "@/domains/shared/finance/insights/InsightParts";
import HelpHint from "@/domains/shared/help/HelpHint";
import { KpiStrip } from "@/shared/components/Data/Kpi";
import { PageHead } from "@/shared/components/Data/Panel";
import { StatusBadge } from "@/shared/components/Data/Pills";
import Empty from "@/shared/components/Feedback/Empty";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import Select from "@/shared/components/Forms/Select";
import { PersonLine } from "@/shared/components/Identity/People";
import { DOMAIN_LABEL } from "@/shared/format/labels";
import { money } from "@/shared/format/money";
import { fmtDate, fmtH } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import { cx } from "@/shared/utils/cx";
import { rowProps, spotProps } from "@/shared/utils/protonSpot";
import { LEVELS, useWorkload, type Workload, type WorkloadPerson, type WorkloadSign } from "./workloadApi";

const ALL = "all";

/**
 * Who of the business is overloaded and who has room: Design employees by their hours over the last 4 weeks and what
 * is ahead of them, site staff by the sites they oversee. Every level, sign and rank is the API's, from rules it states;
 * it says how much is on someone's plate, never how well they work, and never their pay.
 */
export default function WorkloadPage() {
    const domain = useDomain();
    const design = domain === "design";
    const [team, setTeam] = useState<string>(ALL);
    const teams = useTeams(domain);
    const query = useWorkload(domain, team === ALL ? null : Number(team));
    const w = query.data;
    const home = design ? "Overview" : "Dashboard";
    const sub = !w ? " "
        : design && w.hoursFrom && w.hoursTo
            ? `Hours from ${fmtDate(w.hoursFrom)} to ${fmtDate(w.hoursTo)}, and what is ahead up to ${fmtDate(w.aheadTo)}`
            : `Site staff by the sites they oversee, and what is ahead up to ${fmtDate(w.aheadTo)}`;

    return (
        <div className="page">
            <PageHead
                crumbs={<><Link to={`/${domain}/overview`}>{home}</Link><Icon name="chevronRight" /><span>Workload</span></>}
                title="Workload"
                sub={sub} />

            {(teams.data?.length ?? 0) > 0 && (
                <div className="filters">
                    <Select className="select sm" style={{ width: 210 }} aria-label="Department" value={team} onChange={setTeam}
                        options={[{ value: ALL, label: "All departments" }, ...(teams.data ?? []).map((t) => ({ value: String(t.id), label: t.name }))]} />
                </div>
            )}

            {loadFailed(query) ? <div className="panel"><div className="panel-body"><LoadError error={query.error} retry={() => query.refetch()} what="the workload" /></div></div> : (
                <KpiStrip spot="workload_figures" loading={!w} items={[
                    { key: "overloaded", figure: "overloaded", label: "Overloaded", value: w?.counts.overloaded ?? "-", hint: "A hard sign, such as a lot of overtime or many sites, or two signs or more." },
                    { key: "busy", figure: "busy", label: "Busy", value: w?.counts.busy ?? "-", hint: "One sign of load." },
                    { key: "steady", figure: "steady", label: "Steady", value: w?.counts.steady ?? "-", hint: "No sign of load, and no room shown." },
                    { key: "room", figure: "has_room", label: "Has room", value: w?.counts.hasRoom ?? "-", hint: "No sign of load, and room shown. Never someone away soon." },
                ]} />
            )}

            {loadFailed(query) ? null : !w ? <div className="panel mt"><div className="panel-body"><SkeletonLines lines={8} /></div></div> : <People workload={w} design={design} />}
        </div>
    );
}

function People({ workload: w, design }: { workload: Workload; design: boolean }) {
    const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
    const toggle = (id: number) => setOpen((o) => {
        const next = new Set(o);
        if (!next.delete(id)) next.add(id);
        return next;
    });
    const columns = design ? 8 : 7;
    return (
        <div className="panel mt" role="region" aria-label="Workload by person" {...spotProps("workload_people")}>
            <div className="panel-head">
                <div className="grow">
                    <div className="panel-title">
                        By person
                        <HelpHint article="workload" label="workload">Each level comes from stated rules, never a score. It shows how much is on someone's plate, never how well they work, and never their pay.</HelpHint>
                    </div>
                    <div className="panel-sub">Most loaded first. Room rank 1 has the most room. Open a person to see their {design ? "projects" : "sites"} and the rules behind their level.</div>
                </div>
            </div>
            {w.people.length === 0 ? (
                <div className="panel-body">
                    <Empty art="time" title="Nobody to show" text={`Workload reads the employees of ${DOMAIN_LABEL[w.domain as keyof typeof DOMAIN_LABEL] ?? w.domain}. Admins and super admins aren't read.`} />
                </div>
            ) : (
                <div className="tbl-wrap">
                    <table className="tbl tbl-min" aria-label="Workload by person">
                        <thead>
                            <tr>
                                <th>Employee</th>
                                <th>Level</th>
                                <th>Why</th>
                                {design && <th className="r" title="Logged of the hours there were to log, over the last 4 weeks">Logged</th>}
                                {design ? <th className="r">Overtime</th> : <th className="r">Active sites</th>}
                                <th className="r" title="Their requirements past their deadline, and due in the next 2 weeks">Requirements</th>
                                <th className="r" title="Meetings they are in over the next 7 days">Meetings</th>
                                <th className="r" title="1 has the most room">Room rank</th>
                            </tr>
                        </thead>
                        <tbody>
                            {w.people.map((p) => (
                                <PersonRows key={p.userId} person={p} design={design} columns={columns} open={open.has(p.userId)} onToggle={() => toggle(p.userId)} />
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            <div className="panel-foot"><BasisNote basis={w.basis} label="How workload is worked out" /></div>
        </div>
    );
}

/** The facts behind a level, in the API's words; the rule shows on hover and when the row is open. */
function Facts({ signs, className }: { signs: WorkloadSign[]; className?: string }) {
    return <>{signs.map((s) => <div key={s.kind} className={className} title={s.rule}>{s.fact}</div>)}</>;
}

type PersonRowsProps = { person: WorkloadPerson; design: boolean; columns: number; open: boolean; onToggle: () => void };

function PersonRows({ person: p, design, columns, open, onToggle }: PersonRowsProps) {
    const level = LEVELS[p.level];
    const requirements = p.requirements.overdue || p.requirements.dueSoon
        ? `${p.requirements.overdue} overdue · ${p.requirements.dueSoon} due`
        : "-";
    const activeSites = p.projects.filter((x) => x.status === "active").length;
    const reasons = [...p.signs, ...p.room, ...p.caveats];
    return (
        <Fragment>
            <tr aria-label={p.name} {...rowProps("person", p.userId)}>
                <td>
                    <div className="row" style={{ gap: 6 }}>
                        <button type="button" className="icon-btn" aria-expanded={open} aria-label={`${open ? "Hide" : "Show"} ${p.name}'s details`} onClick={onToggle}>
                            <Icon name={open ? "chevronDown" : "chevronRight"} />
                        </button>
                        <PersonLine person={{ id: p.userId, name: p.name, photoFileId: p.photoFileId }} size={24} link sub={p.department ?? false} />
                    </div>
                </td>
                <td><span className={cx("badge", level.cls)}>{level.label}</span></td>
                <td style={{ fontSize: 12.5 }}>
                    <Facts signs={p.signs} />
                    <Facts signs={p.room} className="up" />
                    <Facts signs={p.caveats} className="muted" />
                    {reasons.length === 0 && <span className="muted">No sign of load</span>}
                </td>
                {design && (
                    <td className="r mono">
                        {p.hours ? <>{fmtH(p.hours.loggedMinutes)} <span className="muted">of {fmtH(p.hours.availableMinutes)}</span> · {money.pct(p.hours.pace)}</> : "-"}
                    </td>
                )}
                {design
                    ? <td className={p.hours?.overtimeMinutes ? "r mono ot-text" : "r mono muted"}>{p.hours?.overtimeMinutes ? fmtH(p.hours.overtimeMinutes) : "-"}</td>
                    : <td className="r num">{activeSites}</td>}
                <td className={p.requirements.overdue ? "r num down" : "r num"}>{requirements}</td>
                <td className="r num">{p.meetings.count ? `${p.meetings.count} · ${fmtH(p.meetings.minutes)}` : "-"}</td>
                <td className="r num"><b>{p.roomRank}</b></td>
            </tr>
            {open && (
                <tr>
                    <td colSpan={columns} style={{ paddingLeft: 48 }}>
                        {reasons.length > 0 && (
                            <ul aria-label={`Why ${p.name} is ${level.label.toLowerCase()}`} style={{ margin: "0 0 10px", paddingLeft: 18 }}>
                                {reasons.map((s) => <li key={s.kind}><b>{s.fact}</b> <span className="muted">The rule: {s.rule}.</span></li>)}
                            </ul>
                        )}
                        {p.away && <div className="muted" style={{ marginBottom: 8 }}>Off from {fmtDate(p.away.firstDay)} to {fmtDate(p.away.lastDay)}{p.away.offToday ? ", off today" : ""}.</div>}
                        {p.projects.length === 0 ? <span className="muted">{design ? "No open project worked on in the last 2 weeks." : "No site to oversee."}</span> : (
                            <table className="tbl" aria-label={`${p.name}'s ${design ? "projects" : "sites"}`}>
                                <thead>
                                    <tr>
                                        <th>{design ? "Project" : "Site"}</th>
                                        <th>Status</th>
                                        <th className="r">Target date</th>
                                        {design && <th className="r">Their hours, 2 weeks</th>}
                                    </tr>
                                </thead>
                                <tbody>
                                    {p.projects.map((x) => (
                                        <tr key={x.projectId}>
                                            <td>{x.title}</td>
                                            <td><StatusBadge status={x.status} /></td>
                                            <td className={x.due ? "r num down" : "r num"}>{x.targetDate ? fmtDate(x.targetDate) : "-"}</td>
                                            {design && <td className="r mono">{x.minutes != null ? fmtH(x.minutes) : "-"}</td>}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </td>
                </tr>
            )}
        </Fragment>
    );
}
