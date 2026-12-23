import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import { loadFailed } from "@/api/queryState";
import { P } from "@/app/permissions/codes";
import { usePermissions } from "@/app/permissions/usePermissions";
import { canOpen } from "@/app/routing/routeTable";
import { useCurrentUser } from "@/app/session/useSession";
import { PageHead } from "@/shared/components/Data/Panel";
import { ProjectTile } from "@/shared/components/Data/Bits";
import Empty from "@/shared/components/Feedback/Empty";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { toast } from "@/shared/components/Feedback/toast";
import Modal from "@/shared/components/Overlays/Modal";
import { PROJECT_STATUS } from "@/shared/components/Data/status";
import Avatar from "@/shared/components/Identity/Avatar";
import { money } from "@/shared/format/money";
import { fmtDateY } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import { clickable } from "@/shared/utils/clickable";
import { cx } from "@/shared/utils/cx";
import { useEmployee } from "../../design/people/peopleWorkApi";
import { personName, useDomainPeople } from "../../shared/people/peopleApi";
import type { Project } from "../../shared/projects/projectsApi";
import { projectLabel } from "../../shared/projects/projectCodes";
import { useProjects } from "../../shared/projects/projectsApi";
import BoqProgressPanel from "../boqs/BoqProgressPanel";
import { SiteLogBrowser, WriteSiteLog } from "./SiteLogs";
import { useMySites, useSetSiteStaff } from "./siteLogsApi";
import { rowProps, spotProps } from "@/shared/utils/protonSpot";

/** Pick the Execution employees who oversee a site: each one a chip, on or off. */
export function StaffPicker({ value, onChange }: { value: number[]; onChange: (ids: number[]) => void }) {
    const people = useDomainPeople("execution", true, { role: "employee", status: "active" });
    if (!people.data) return <SkeletonLines lines={1} />;
    if (people.data.length === 0) return <div className="muted">No active Execution employee yet: invite one first.</div>;
    return (
        <div className="chips" role="group" aria-label="Site staff">
            {people.data.map((p) => {
                const on = value.includes(p.id);
                return (
                    <button key={p.id} type="button" className={cx("chip", on && "on")} aria-pressed={on}
                        onClick={() => onChange(on ? value.filter((id) => id !== p.id) : [...value, p.id])}>
                        {on && <Icon name="check" style={{ width: 12, height: 12 }} />}{personName(p)}
                    </button>
                );
            })}
        </div>
    );
}

/** A site staff member's home: what happened on site today, written as logs, and every log they wrote before. */
export function DailyLogPage() {
    const sites = useMySites();
    const isOpen = (s: { status: string }) => s.status === "active" || s.status === "hold";
    const open = (sites.data ?? []).filter(isOpen);
    // a closed site stays in the list, greyed out, so it doesn't seem to be missing: it takes no new logs
    const options = (sites.data ?? []).map((s) => isOpen(s)
        ? { value: String(s.id), label: s.title }
        : { value: String(s.id), label: `${s.title} (${PROJECT_STATUS[s.status].label.toLowerCase()})`, disabled: true });

    return (
        <div className="page">
            <PageHead title="Daily log" sub="What happened on your sites: deliveries, shortages, delays. Write a log as it happens; each one is kept on its own." />
            {loadFailed(sites) ? <LoadError error={sites.error} retry={() => sites.refetch()} what="your sites" />
                : !sites.data ? <SkeletonLines lines={4} />
                    : open.length === 0 ? <Empty art="search" title="You oversee no open site" text="An admin puts you on a site when it starts. Completed and archived sites take no new logs." />
                        : <WriteSiteLog sites={options} />}
            <SiteLogBrowser mine title="Your logs" sites={(sites.data ?? []).map((s) => ({ value: String(s.id), label: s.title }))} spot="daily_log_logs" />
        </div>
    );
}

/** The sites a staff member oversees, newest first: each opens its page, where its weekly labour is reported and its progress recorded. */
export function MySitesPage() {
    const sites = useMySites();
    const navigate = useNavigate();

    return (
        <div className="page">
            <PageHead title="My sites" sub="The sites you oversee. Open one to report its weekly ground labour, or, under Site staff, to write its logs and record its progress." />
            {loadFailed(sites) ? <LoadError error={sites.error} retry={() => sites.refetch()} what="your sites" />
                : !sites.data ? <SkeletonLines lines={4} />
                    : sites.data.length === 0 ? <Empty art="search" title="You oversee no site yet" text="An admin puts you on a site when it starts." />
                        : (
                            <div className="grid g-3" role="list" aria-label="My sites">
                                {sites.data.map((s) => (
                                    <div key={s.id} role="listitem">
                                        <div className="panel click" {...clickable(() => navigate(`/execution/projects/${s.id}`), "link")}>
                                            <div className="panel-body">
                                                <div className="row" style={{ gap: 10 }}>
                                                    <ProjectTile />
                                                    <div className="grow" style={{ minWidth: 0 }}>
                                                        <div className="trunc site-card-title" style={{ fontWeight: 650 }}>{s.title}</div>
                                                        <div className="muted trunc" style={{ fontSize: 12 }}>{[s.clientName, s.location].filter(Boolean).join(" · ") || "-"}</div>
                                                    </div>
                                                </div>
                                                <div className="row spread mt" style={{ fontSize: 12 }}>
                                                    <span className="badge">{PROJECT_STATUS[s.status].label}</span>
                                                    <span className="muted">since {fmtDateY(s.assignedAt)}</span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
        </div>
    );
}

/** Every site's daily logs, for Execution admins: by person, site, days and words. */
export function SiteLogsPage() {
    const people = useDomainPeople("execution", true, { role: "employee" });
    const projects = useProjects({ domain: "execution", pageSize: 100 });

    return (
        <div className="page">
            <PageHead title="Daily logs" sub="What site staff noted on their sites, newest first. Losses are worked out from these later." />
            <SiteLogBrowser mine={false} title="All logs"
                people={(people.data ?? []).map((p) => ({ value: String(p.id), label: personName(p) }))}
                sites={(projects.data?.items ?? []).map((p) => ({ value: String(p.id), label: projectLabel(p) }))} />
        </div>
    );
}

/**
 * One of a site's staff: their photo and name for everyone (opening their profile for those who may), their email for those who see people (employee:view), and
 * their current pay for those the API shows it to (financial or pay access). What they cost the site isn't worked out
 * yet: site staff are paid monthly and log no hours, so no share of their pay is counted on a site.
 */
function StaffRow({ person }: { person: { id: number; name: string } }) {
    const permissions = usePermissions();
    const employee = useEmployee(person.id, permissions.has(P.EMPLOYEE_VIEW)).data;
    const pay = employee?.currentPay;
    // their photo and name open their profile, for those who may open it
    const profile = canOpen(permissions, "execution", `people/${person.id}`) ? `/execution/people/${person.id}` : null;
    const who = (
        <span className="row" style={{ gap: 8 }}>
            <Avatar person={{ name: person.name, photoFileId: employee?.photoFileId }} size={28} />
            <b className="trunc">{person.name}</b>
        </span>
    );
    return (
        <tr {...rowProps("person", person.id)}>
            <td>{profile ? <Link to={profile} className="link-plain" title={`Open ${person.name}'s profile`}>{who}</Link> : who}</td>
            <td className="muted trunc">{employee?.email ?? "-"}</td>
            <td className="r mono nowrap">{pay ? `${money.exact(pay.amount, pay.currency)} / month` : <span className="muted">-</span>}</td>
            <td className="r muted nowrap">Not counted yet</td>
        </tr>
    );
}

/**
 * A site's staff and its daily logs, in its Site staff part: admins change who oversees it, staff write its logs and
 * record its progress by value (shown here to those who don't have the site's BOQs part, where it otherwise sits).
 */
export function SiteStaffPanels({ project, progress = false }: { project: Project; progress?: boolean }) {
    const permissions = usePermissions();
    const me = useCurrentUser();
    const [params, setParams] = useSearchParams();
    const [changing, setChanging] = useState(false);
    // ?staff=edit opens the window to change who oversees the site (Proton opens it): for whoever may edit the site, and it only shows
    const linked = params.get("staff") === "edit" && permissions.has(P.PROJECT_EDIT);
    const closeChanging = () => { setChanging(false); if (params.has("staff")) { params.delete("staff"); setParams(params, { replace: true }); } };
    const staff = project.staff ?? [];
    const onTeam = staff.some((s) => s.id === me.id);
    const open = project.status === "active" || project.status === "hold";
    const readsAll = permissions.has(P.SITE_LOG_VIEW_ALL);

    return (
        <>
            <div className="panel mt" aria-label="Site staff" {...spotProps("site_staff")}>
                <div className="panel-head">
                    <div className="grow">
                        <div className="panel-title">Site staff</div>
                        <div className="panel-sub">Who oversees this site: they report its ground labour and write its daily logs below.</div>
                    </div>
                    {permissions.has(P.PROJECT_EDIT) && <div className="panel-tools"><button className="btn btn-sm" onClick={() => setChanging(true)}><Icon name="edit" />Change</button></div>}
                </div>
                {staff.length === 0 ? <div className="panel-body"><div className="muted">Nobody yet. Add someone when the site needs its daily logs and labour reports.</div></div> : (
                    <div className="tbl-wrap">
                        <table className="tbl tbl-min-sm">
                            <thead>
                                <tr>
                                    <th>Name</th><th>Email</th><th className="r">Pay</th>
                                    <th className="r" title="Site staff are paid monthly and log no hours, so their pay isn't counted in a site's costs yet">Cost on this site</th>
                                </tr>
                            </thead>
                            <tbody>{staff.map((s) => <StaffRow key={s.id} person={s} />)}</tbody>
                        </table>
                    </div>
                )}
            </div>
            {onTeam && open && permissions.has(P.SITE_LOG_CREATE) && <div className="mt"><WriteSiteLog sites={[]} fixedSiteId={project.id} /></div>}
            {progress && <BoqProgressPanel project={project} />}
            {(readsAll || onTeam) && <SiteLogBrowser mine={!readsAll} projectId={project.id} title="Daily logs" spot="site_daily_logs" />}
            {(changing || linked) && <SiteStaffModal project={project} onClose={closeChanging} />}
        </>
    );
}

function SiteStaffModal({ project, onClose }: { project: Project; onClose: () => void }) {
    const save = useSetSiteStaff(project.id);
    const [chosen, setChosen] = useState<number[]>((project.staff ?? []).map((s) => s.id));

    return (
        <Modal title="Site staff" sub={project.title} onClose={onClose}
            foot={
                <>
                    <div className="grow">{save.error != null && <span className="err"><Icon name="alert" /><ErrorMessage error={save.error} /></span>}</div>
                    <button className="btn" onClick={onClose}>Cancel</button>
                    <button className="btn btn-primary" disabled={save.isPending} onClick={() => {
                        save.mutate(chosen, { onSuccess: () => { toast({ text: "Site staff saved", sub: project.title, icon: "checkCircle" }); onClose(); } });
                    }}>{save.isPending ? "Saving…" : "Save"}</button>
                </>
            }>
            <div className="field">
                <label className="label">Who oversees the site</label>
                <StaffPicker value={chosen} onChange={setChosen} />
                <div className="hint">Someone taken off keeps the logs and labour they recorded, but records nothing new here. A site can have nobody until it needs them.</div>
            </div>
        </Modal>
    );
}
