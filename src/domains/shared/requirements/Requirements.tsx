import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { errorMessage } from "@/api/errors";
import { P } from "@/app/permissions/codes";
import { usePermissions } from "@/app/permissions/usePermissions";
import { useCurrentUser } from "@/app/session/useSession";
import { Bar } from "@/shared/components/Data/Bits";
import { Kpi } from "@/shared/components/Data/Kpi";
import Panel from "@/shared/components/Data/Panel";
import Empty from "@/shared/components/Feedback/Empty";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { toast } from "@/shared/components/Feedback/toast";
import DateInput from "@/shared/components/Forms/DateInput";
import { FieldError } from "@/shared/components/Forms/Field";
import PeoplePicker from "@/shared/components/Forms/PeoplePicker";
import { Segmented } from "@/shared/components/Forms/Filters";
import { Avatars, PersonName } from "@/shared/components/Identity/People";
import MenuButton from "@/shared/components/Overlays/MenuButton";
import Modal from "@/shared/components/Overlays/Modal";
import { companyToday, daysBetween, fmtDate } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import { cx } from "@/shared/utils/cx";
import { personName, useDomainPeople } from "../people/peopleApi";
import {
    useAddRequirement, useDeleteRequirement, useRequirements, useTickRequirement, useUpdateRequirement,
    type Requirement, type SaveRequirementBody,
} from "./requirementsApi";
import { loadFailed } from "@/api/queryState";
import FilledNote from "@/domains/shared/proton/FilledNote";
import { fillChange, fillEmpty, useProtonForm } from "@/domains/shared/proton/formFill";
import { rowProps } from "@/shared/utils/protonSpot";

type Person = { id: number; name: string };

/** "Hana, Sarah": first names, each opening that person's profile. */
export function NameList({ people }: { people: Person[] }) {
    return (
        <span>
            {people.map((p, i) => (
                <span key={p.id}>{i > 0 && ", "}<PersonName person={p} text={p.name.split(" ")[0]} /></span>
            ))}
        </span>
    );
}

/** A requirement's deadline, red once overdue and amber within the week. */
export function DeadlineTag({ deadline, done }: { deadline: string | null; done: boolean }) {
    if (!deadline) return null;
    const days = daysBetween(companyToday(), deadline);
    const overdue = !done && days < 0;
    const soon = !done && !overdue && days <= 7;
    return (
        <span className={cx("req-due", overdue && "overdue", soon && "soon")}>
            <Icon name="calendar" />{overdue ? "Overdue · " : "Due "}{fmtDate(deadline)}{soon ? ` · ${days === 0 ? "today" : `${days}d`}` : ""}
        </span>
    );
}

/** Who a requirement may be assigned to: the domain's employees (not admins), active or invited. */
function useAssignable(domain: string, enabled: boolean) {
    const people = useDomainPeople(domain, enabled, { role: "employee" });
    return (people.data ?? [])
        .filter((p) => p.status !== "deactivated")
        .map((p) => ({ id: p.id, name: personName(p), team: p.team?.name ?? null, photoFileId: p.photoFileId }))
        .sort((a, b) => a.name.localeCompare(b.name));
}

type ReqFormProps = {
    domain: string;
    /** The project, for a new requirement: Proton fills only the one its fill is for. */
    projectId: number;
    requirement?: Requirement;
    busy?: boolean;
    error?: unknown;
    onSubmit: (body: SaveRequirementBody) => Promise<unknown>;
    onCancel?: () => void;
};

function ReqForm({ domain, projectId, requirement, busy, error, onSubmit, onCancel }: ReqFormProps) {
    const permissions = usePermissions();
    const options = useAssignable(domain, permissions.has(P.EMPLOYEE_VIEW));
    const [text, setText] = useState(requirement?.text ?? "");
    const [who, setWho] = useState<number[]>(requirement?.assignees.map((a) => a.id) ?? []);
    const [due, setDue] = useState(requirement?.deadline ?? "");
    // Proton fills the add form (or the requirement being edited): its text, deadline and the people it assigns
    const proton = useProtonForm("requirement", requirement?.id ?? null, (fill) => {
        const v = fill.requirement;
        const done: string[] = [];
        if (!v) return done;
        const fillText = requirement ? fillChange : fillEmpty;
        fillText(text, v.text, setText, "requirement", done);
        fillText(due, v.deadline, setDue, "deadline", done);
        const known = (v.assigneeIds ?? []).filter((id) => options.some((o) => o.id === id));
        if (known.length > 0 && known.join() !== who.join()) {
            setWho(known);
            done.push("assigned to");
        }
        return done;
    }, requirement ? null : projectId);

    async function submit() {
        if (!text.trim()) return;
        try {
            await onSubmit({ text: text.trim(), assigneeIds: who, deadline: due || null });
            if (!requirement) { setText(""); setWho([]); setDue(""); }
        } catch {
            // Shown under the form.
        }
    }

    return (
        <div className="req-form" {...proton.guard}>
            <FilledNote fields={proton.filled} />
            <textarea className="textarea" rows={2} placeholder={`What has to be achieved? e.g. ${domain === "execution" ? "Kitchen tiling finished and inspected" : "Concept design approved by the client"}`}
                aria-label="Requirement" value={text} onChange={(e) => setText(e.target.value)} />
            <div className="req-form-row">
                <div className="req-field"><span className="label optional">Assigned to</span><PeoplePicker value={who} onChange={setWho} options={options} /></div>
                <div className="req-field">
                    <span className="label">Deadline</span>
                    <DateInput className="input mono" value={due} placeholder="Optional" onChange={setDue} />
                </div>
                <span className="grow" />
                {onCancel && <button className="btn" onClick={onCancel}>Cancel</button>}
                <button className="btn btn-primary" disabled={!text.trim() || busy} onClick={submit}>
                    <Icon name={requirement ? "check" : "plus"} />{requirement ? "Save" : "Add requirement"}
                </button>
            </div>
            {error != null && <FieldError message={errorMessage(error)} />}
        </div>
    );
}

type ReqRowProps = {
    r: Requirement;
    me: number;
    /** Admins with requirement:manage: tick, edit and delete anything. */
    canManage: boolean;
    /** requirement:complete_own: tick your own (and untick your own ticks). */
    canTickOwn: boolean;
    onToggle: (r: Requirement, done: boolean) => void;
    onEdit?: (r: Requirement) => void;
    onDelete?: (r: Requirement) => void;
    /** The one a link points at (?requirement=): marked and scrolled to, for those who can't open its edit window. */
    pointedAt?: number | null;
};

function ReqRow({ r, me, canManage, canTickOwn, onToggle, onEdit, onDelete, pointedAt }: ReqRowProps) {
    const row = useRef<HTMLDivElement>(null);
    const here = pointedAt === r.id;
    useEffect(() => {
        if (here) row.current?.scrollIntoView?.({ block: "center" });
    }, [here]);
    const mine = r.assignees.some((a) => a.id === me);
    const canTick = canManage || (canTickOwn && mine && (!r.isDone || r.doneBy?.id === me));
    return (
        <div ref={row} className={cx("req", r.isDone && "done", mine && "mine")} aria-current={here ? "true" : undefined}
            style={here ? { background: "var(--accent-soft)" } : undefined} {...rowProps("requirement", r.id)}>
            {canTick
                ? <input type="checkbox" className="req-check" checked={r.isDone} aria-label="Done" onChange={(e) => onToggle(r, e.target.checked)} />
                : <span className={cx("req-dot", r.isDone && "on")}>{r.isDone && <Icon name="check" />}</span>}
            <div className="grow" style={{ minWidth: 0 }}>
                <div className="req-text">{r.text}</div>
                <div className="req-meta">
                    {r.assignees.length
                        ? <span className="row" style={{ gap: 5 }}><Avatars people={r.assignees} max={4} size={16} link /><NameList people={r.assignees} /></span>
                        : <span className="muted">Not assigned</span>}
                    {mine && <span className="badge badge-new">Assigned to you</span>}
                    <DeadlineTag deadline={r.deadline} done={r.isDone} />
                    {r.isDone && r.doneAt && (
                        <span className="muted">Done {fmtDate(r.doneAt)}{r.doneBy ? ` · ${r.doneBy.name.split(" ")[0]}` : ""}{r.autoDone ? " · when the project was completed" : ""}</span>
                    )}
                </div>
            </div>
            {canManage && onEdit && onDelete && (
                <MenuButton icon="dots" label="Requirement actions" width={160}>
                    {(close) => (
                        <div>
                            <button className="pop-item" onClick={() => { close(); onEdit(r); }}><Icon name="edit" />Edit</button>
                            <button className="pop-item" onClick={() => { close(); onDelete(r); }}><Icon name="trash" />Delete</button>
                        </div>
                    )}
                </MenuButton>
            )}
        </div>
    );
}

function ReqList(props: Omit<ReqRowProps, "r"> & { list: Requirement[] }) {
    const { list, ...row } = props;
    const open = list.filter((r) => !r.isDone), done = list.filter((r) => r.isDone);
    return (
        <div>
            {open.length > 0 && <><div className="u req-group">Open · {open.length}</div>{open.map((r) => <ReqRow key={r.id} r={r} {...row} />)}</>}
            {done.length > 0 && <><div className="u req-group">Done · {done.length}</div>{done.map((r) => <ReqRow key={r.id} r={r} {...row} />)}</>}
        </div>
    );
}

/** Open first (oldest first), then done (latest first), as in the prototype. */
function ordered(items: Requirement[]): Requirement[] {
    return [...items].sort((a, b) =>
        Number(a.isDone) - Number(b.isDone)
        || (a.isDone ? (b.doneAt ?? "").localeCompare(a.doneAt ?? "") : a.createdAt.localeCompare(b.createdAt)));
}

/**
 * A project's Requirements tab (the prototype's P.ProjectRequirements), for everyone with requirement:view:
 * requirement:manage adds, edits and ticks any, requirement:complete_own ticks one's own.
 */
export function ProjectRequirementsTab({ project }: { project: { id: number; domain: string; status: string } }) {
    const permissions = usePermissions();
    const me = useCurrentUser().id;
    const query = useRequirements(project.id);
    const add = useAddRequirement(project.id);
    const update = useUpdateRequirement(project.id);
    const tick = useTickRequirement(project.id);
    const remove = useDeleteRequirement(project.id);
    const [picked, setPicked] = useState<Requirement | null>(null);
    const [show, setShow] = useState<"all" | "open" | "done">("all");
    // ?requirement={id} opens that one's edit window (Proton fills it there)
    const [params, setParams] = useSearchParams();
    const locked = project.status === "completed" || project.status === "archived";
    const canManage = permissions.has(P.REQUIREMENT_MANAGE) && !locked;
    const canTickOwn = permissions.has(P.REQUIREMENT_COMPLETE_OWN) && !locked;

    const data = query.data;
    const list = ordered(data?.items ?? []);
    const open = list.filter((r) => !r.isDone).length;
    const mineOpen = list.filter((r) => !r.isDone && r.assignees.some((a) => a.id === me)).length;
    const shown = show === "open" ? list.filter((r) => !r.isDone) : show === "done" ? list.filter((r) => r.isDone) : list;
    const linked = canManage ? list.find((r) => String(r.id) === params.get("requirement")) ?? null : null;
    const editing = picked ?? linked;
    const pointedAt = canManage ? null : Number(params.get("requirement")) || null;
    const setEditing = (next: Requirement | null) => {
        setPicked(next);
        if (next == null && params.has("requirement")) {
            params.delete("requirement");
            setParams(params, { replace: true });
        }
    };

    function onToggle(r: Requirement, done: boolean) {
        tick.mutate({ id: r.id, done }, {
            onSuccess: () => toast({ text: done ? "Requirement done" : "Requirement reopened", icon: "checkCircle" }),
            onError: (e) => toast({ text: "That didn't save", sub: errorMessage(e), icon: "alert" }),
        });
    }
    function onDelete(r: Requirement) {
        remove.mutate(r.id, {
            onSuccess: () => toast({ text: "Requirement deleted", icon: "trash" }),
            onError: (e) => toast({ text: "That didn't delete", sub: errorMessage(e), icon: "alert" }),
        });
    }

    return (
        <div>
            <div className="kpis">
                <Kpi label="Progress" value={data ? `${data.progressPct}%` : "-"} sub={<div style={{ width: 88 }}><Bar value={data?.progressPct ?? 0} hideValue /></div>} />
                <Kpi label="Requirements done" value={data ? `${data.done} of ${data.total}` : "-"} sub={<span>progress = done ÷ total</span>} />
                <Kpi label="Still open" value={data ? open : "-"} />
                <Kpi label="Overdue" value={data?.overdue ?? "-"} sub={<span className={data?.overdue ? "down" : "muted"}>{data?.overdue ? "past their deadline" : "nothing late"}</span>} />
            </div>

            {locked ? (
                <div className="banner done mt" style={{ marginBottom: 0 }}>
                    <Icon name="checkCircle" />
                    <div className="grow">This project is {project.status}. Its requirements are kept as they were closed - reopen the project to change them.</div>
                </div>
            ) : canManage && (
                <Panel className="mt" title="Add a requirement"
                    sub="Something that has to be achieved for this project to be done. Assign it to employees of this business, or leave it open.">
                    <ReqForm domain={project.domain} projectId={project.id} busy={add.isPending} error={add.error}
                        onSubmit={(body) => add.mutateAsync(body).then(() => toast({
                            text: `Requirement added${body.assigneeIds.length ? ` · ${body.assigneeIds.length} notified` : ""}`, icon: "checkCircle",
                        }))} />
                </Panel>
            )}

            <Panel className="mt" bodyStyle={{ paddingTop: 2 }} title="Requirements"
                sub={`${canManage || canTickOwn ? "Tick one when it is achieved - the project's progress follows." : "The project's progress is worked out from how many are done."}${mineOpen ? ` ${mineOpen} open assigned to you.` : ""}`}
                tools={data && (
                    <Segmented value={show} onChange={setShow} options={[
                        { value: "all", label: `All ${data.total}` }, { value: "open", label: `Open ${open}` }, { value: "done", label: `Done ${data.done}` },
                    ]} />
                )} spot="project_requirements">
                {query.isPending ? <SkeletonLines lines={4} />
                        : loadFailed(query) ? <LoadError error={query.error} retry={() => query.refetch()} what="the requirements" />
                            : shown.length ? (
                                <ReqList list={shown} me={me} canManage={canManage} canTickOwn={canTickOwn}
                                    onToggle={onToggle} onEdit={setEditing} onDelete={onDelete} pointedAt={pointedAt} />
                            ) : (
                                <Empty art="done" title={data?.total ? "Nothing here" : "No requirements yet"}
                                    text={data?.total ? "Try another filter." : "Add what this project has to achieve. Progress is worked out from how many are done."} />
                            )}
            </Panel>

            {editing && (
                <Modal title="Edit requirement" onClose={() => setEditing(null)}>
                    <ReqForm domain={project.domain} projectId={project.id} requirement={editing} busy={update.isPending} error={update.error} onCancel={() => setEditing(null)}
                        onSubmit={(body) => update.mutateAsync({ id: editing.id, body }).then(() => {
                            setEditing(null);
                            toast({ text: "Requirement updated", icon: "checkCircle" });
                        })} />
                </Modal>
            )}
        </div>
    );
}
