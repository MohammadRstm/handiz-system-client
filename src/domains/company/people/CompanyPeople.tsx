import { useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { P } from "@/app/permissions/codes";
import type { Domain } from "@/app/permissions/permissions";
import { usePermissions } from "@/app/permissions/usePermissions";
import { loadFailed } from "@/api/queryState";
import { Presence } from "@/shared/components/Data/Bits";
import { StatusBadge } from "@/shared/components/Data/Pills";
import Pager from "@/shared/components/Data-Tables/Pager";
import Empty from "@/shared/components/Feedback/Empty";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { ChipGroup, SearchInput } from "@/shared/components/Forms/Filters";
import Select from "@/shared/components/Forms/Select";
import { PersonLine } from "@/shared/components/Identity/People";
import { DOMAIN_LABEL } from "@/shared/format/labels";
import { fmtDateY } from "@/shared/format/time";
import useDebounce from "@/shared/hooks/useDebounce";
import Icon from "@/shared/icons/Icon";
import PersonActions from "../../design/people/PersonActions";
import { OffBadge } from "../../shared/timeOff/OffBadge";
import InviteModal from "../../shared/people/InviteModal";
import StaffTimeOffModal from "../../design/people/StaffTimeOffModal";
import AddSupportStaffModal from "./AddSupportStaffModal";
import { personName, usePeople, type EmployeeSummary } from "../../shared/people/peopleApi";

type Status = "all" | "active" | "invited" | "deactivated";
type Where = "all" | "design" | "execution" | "website" | "social" | "talent" | "company" | "staff";

const PAGE = 25;
const ROLE: Record<string, string> = { super_admin: "Super admin", admin: "Admin", employee: "Employee", staff: "Support staff" };

/** Where the filter looks: a business, the super admins above both, or the support staff (who have no business). */
const whereParams = (where: Where) =>
    where === "company" ? { role: "super_admin" } : where === "staff" ? { role: "staff" } : where === "all" ? {} : { domain: where };

/**
 * Everyone in the company, in both businesses and above them (employee:view): who is working, who is still
 * invited and who has left. People are added by invitation, and never edited here: their account is ended and
 * started again (deactivate and reactivate), which keeps their history. Their details are on their profile.
 * Given a business, it lists only that business's people (its Employees page, for someone who can't see
 * everyone's hours); given the website, social media or talent, its staff.
 */
export default function CompanyPeople({ domain }: { domain?: Domain | "website" | "social" | "talent" }) {
    const permissions = usePermissions();
    const service = domain === "website" || domain === "social" || domain === "talent";
    const [search, setSearch] = useState("");
    const [status, setStatus] = useState<Status>("all");
    const [where, setWhere] = useState<Where>(domain ?? "all");
    const [page, setPage] = useState(1);
    const [inviting, setInviting] = useState(false);
    const [addingStaff, setAddingStaff] = useState(false);
    const topRef = useRef<HTMLDivElement>(null);
    const typed = useDebounce({ value: search.trim(), debounceTimeMs: 300 });
    // ?person=<id> (from a security alert) lists only that person, with their actions at hand
    const [params, setParams] = useSearchParams();
    const personParam = Number(params.get("person"));
    const only = Number.isInteger(personParam) && personParam > 0 ? personParam : undefined;
    const query = usePeople({ id: only, search: typed, status: status === "all" ? undefined : status, ...whereParams(where), page, pageSize: PAGE });
    const list = query.data;
    const canInvite = permissions.hasAny(P.EMPLOYEE_INVITE, P.EMPLOYEE_INVITE_SUPER_ADMIN);
    // support staff belong to no business: only the super admins add them, from the company's list
    const canAddStaff = !domain && permissions.isSuperAdmin && permissions.hasAll(P.EMPLOYEE_INVITE, P.EMPLOYEE_PAY_MANAGE);
    // ?addStaff=1 and ?staffOff={id} (Proton) open the support staff windows: the second only for a support staff member
    const addStaffAsked = params.get("addStaff") === "1" && canAddStaff;
    const staffOffId = Number(params.get("staffOff")) || null;
    const staffOffPerson = usePeople({ id: staffOffId ?? undefined, role: "staff", page: 1, pageSize: 1 }, staffOffId != null && !domain && permissions.has(P.TIME_OFF_DECIDE)).data?.items.find((p) => p.id === staffOffId);
    const closeLinked = (key: string) => { params.delete(key); setParams(params, { replace: true }); };
    // ?invite=1 (from search) opens the invitation
    const asked = params.get("invite") === "1" && canInvite;
    const closeInvite = () => {
        setInviting(false);
        if (asked) { params.delete("invite"); setParams(params, { replace: true }); }
    };
    // a filter starts again from the first page
    const showEveryone = () => { params.delete("person"); setParams(params, { replace: true }); setPage(1); };
    const filter = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };

    return (
        <div ref={topRef}>
            <div className="filters">
                <SearchInput width={240} value={search} onChange={filter(setSearch)} placeholder="Search name, position or email" />
                <ChipGroup value={status} onChange={filter(setStatus)} aria-label="Status" options={[
                    { value: "all", label: "Everyone" }, { value: "active", label: "Active" }, { value: "invited", label: "Invited" }, { value: "deactivated", label: "Left" },
                ]} />
                <div className="grow" />
                {!domain && (
                    <Select className="select sm" style={{ width: 170 }} aria-label="Business" value={where} onChange={filter(setWhere)} options={[
                        { value: "all", label: "Everyone" }, { value: "design", label: "Design" }, { value: "execution", label: "Execution" },
                        { value: "website", label: "Website" }, { value: "social", label: "Social media" }, { value: "talent", label: "Talent" }, { value: "company", label: "Super admins" },
                        ...(permissions.isSuperAdmin ? [{ value: "staff" as const, label: "Support staff" }] : []),
                    ]} />
                )}
                {canAddStaff && <button className="btn btn-sm" onClick={() => setAddingStaff(true)}><Icon name="plus" />Add support staff</button>}
                {canInvite && <button className="btn btn-primary btn-sm" onClick={() => setInviting(true)}><Icon name="userPlus" />{service ? "Add staff" : "Add person"}</button>}
            </div>

            {only && (
                <p className="hint" style={{ marginBottom: 10 }}>
                    Showing one person · <button type="button" className="link" onClick={showEveryone}>Show everyone</button>
                </p>
            )}

            <div className="panel">
                {loadFailed(query) ? <div className="panel-body"><LoadError error={query.error} retry={() => query.refetch()} what="the people" /></div>
                    : !list ? <div className="panel-body"><SkeletonLines lines={8} /></div>
                        : list.items.length === 0 ? (
                            <Empty art="search" title={typed || status !== "all" || where !== "all" ? "Nobody matches" : "Nobody here yet"}
                                text={typed || status !== "all" || where !== "all" ? "Try another filter or clear the search." : "Add the first person: they get an invitation by email."} />
                        ) : (
                            <>
                                <div className="tbl-wrap">
                                    <table className="tbl tbl-min">
                                        <thead>
                                            <tr><th>Person</th><th>Access</th>{!domain && <th>Business</th>}{service ? null : <th>Department</th>}<th>Status</th><th>Joined</th><th aria-label="Actions" /></tr>
                                        </thead>
                                        <tbody>{list.items.map((p) => <PersonRow key={p.id} person={p} business={!domain} team={!service} />)}</tbody>
                                    </table>
                                </div>
                                <div className="panel-body" style={{ paddingTop: 0 }}>
                                    <Pager page={page} pageSize={PAGE} total={list.totalCount} onPage={setPage} anchor={topRef} />
                                </div>
                            </>
                        )}
            </div>
            <p className="hint mt">
                People aren't edited here: someone who leaves is deactivated, which ends every session they have open, and reactivated if they come back.
                Their work, pay and messages stay either way. Their details are on their profile.
            </p>

            {(inviting || asked) && <InviteModal domain={domain ?? null} onClose={closeInvite} />}
            {(addingStaff || addStaffAsked) && <AddSupportStaffModal onClose={() => { setAddingStaff(false); if (addStaffAsked) closeLinked("addStaff"); }} />}
            {staffOffPerson && staffOffPerson.role === "staff" && staffOffPerson.status !== "deactivated" && <StaffTimeOffModal person={{ id: staffOffPerson.id, name: personName(staffOffPerson) }} onClose={() => closeLinked("staffOff")} />}
        </div>
    );
}

function PersonRow({ person: p, business, team }: { person: EmployeeSummary; business: boolean; team: boolean }) {
    const name = personName(p);
    // support staff have no account: their stored email is a hidden placeholder, and they're never online
    const staff = p.role === "staff";
    return (
        <tr>
            <td><PersonLine person={{ id: p.id, name, photoFileId: p.photoFileId, online: p.online, domain: p.domain }} size={30} presence={!staff} link={!staff} sub={p.position || (!staff && name !== p.email && p.email)} /></td>
            <td className="nowrap">{ROLE[p.role] ?? p.role}{p.isJoker && <span className="badge" style={{ marginLeft: 6 }} title="Holds a different set of permissions from the role's">Custom</span>}</td>
            {business && <td className="muted nowrap">{p.domain ? DOMAIN_LABEL[p.domain] ?? p.domain : "Company"}</td>}
            {team && <td className="muted nowrap">{p.team?.name ?? "-"}</td>}
            <td className="nowrap">
                {p.status === "invited" ? <StatusBadge status="invited" />
                    : p.status === "deactivated" ? <span className="badge badge-archived"><Icon name="lock" />{p.leftOn ? `Left ${fmtDateY(p.leftOn)}` : "Deactivated"}</span>
                        : p.sessionsRevokedAt ? <span className="badge badge-hold" title={`Sessions ended ${fmtDateY(p.sessionsRevokedAt)}`}><Icon name="lock" />Sign-in suspended</span>
                            : <span className="row wrap" style={{ gap: 6 }}>{staff ? <span className="muted">No account</span> : <Presence online={p.online} lastSeenAt={p.lastSeenAt} />}<OffBadge userId={p.id} /></span>}
            </td>
            <td className="muted nowrap">{p.joinedOn ? fmtDateY(p.joinedOn) : "-"}</td>
            <td className="r"><PersonActions account={{ id: p.id, name, role: p.role, domain: p.domain, status: p.status, leftOn: p.leftOn, sessionsRevokedAt: p.sessionsRevokedAt }} /></td>
        </tr>
    );
}
