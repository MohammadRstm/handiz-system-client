import { useNavigate } from "react-router";
import { useDomain } from "@/app/routing/domainContext";
import { ProjectTile } from "@/shared/components/Data/Bits";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { DeadlineTag } from "./Requirements";
import { useMyRequirements, type MyRequirements } from "./requirementsApi";
import { clickable } from "@/shared/utils/clickable";
import { loadFailed } from "@/api/queryState";
import { rowProps } from "@/shared/utils/protonSpot";

/** One requirement assigned to the person: its project, who else has it and when it is due; it opens the project's Requirements. */
export function MyRequirementRow({ requirement: r }: { requirement: MyRequirements["items"][number] }) {
    const navigate = useNavigate();
    const domain = useDomain();
    return (
        <div className="req click" {...clickable(() => navigate(`/${domain}/projects/${r.project.id}?tab=requirements`), "link")} {...rowProps("requirement", r.id)}>
            <ProjectTile icon={r.project.icon} tint={r.project.tint} size="sm" />
            <div className="grow" style={{ minWidth: 0 }}>
                <div className="req-text">{r.text}</div>
                <div className="req-meta">
                    <span>{r.project.title}</span>
                    {r.otherAssignees.length > 0 && <span className="muted">with {r.otherAssignees.map((x) => x.name.split(" ")[0]).join(", ")}</span>}
                </div>
            </div>
            {r.deadline ? <DeadlineTag deadline={r.deadline} done={false} /> : <span className="muted" style={{ fontSize: 12 }}>No deadline</span>}
        </div>
    );
}

/** Open requirements assigned to the person that carry a deadline, soonest first (the prototype's UI.MyDeadlines). */
export default function MyDeadlines() {
    const query = useMyRequirements();
    const items = query.data?.items ?? [];
    const dated = items.filter((r) => r.deadline).sort((a, b) => a.deadline!.localeCompare(b.deadline!));
    const undated = items.length - dated.length;
    const overdue = query.data?.overdue ?? 0;

    return (
        <div className="panel">
            <div className="panel-head">
                <div className="grow">
                    <div className="panel-title">Your requirement deadlines</div>
                    <div className="panel-sub">Open requirements assigned to you, soonest first{overdue ? <> · <span className="down">{overdue} overdue</span></> : ""}.</div>
                </div>
            </div>
            <div className="panel-body" style={{ paddingTop: 2 }}>
                {loadFailed(query) ? <LoadError error={query.error} retry={() => query.refetch()} what="your requirements" />
                    : !query.data ? <SkeletonLines lines={3} />
                        : dated.length ? dated.map((r) => <MyRequirementRow key={r.id} requirement={r} />) : <div className="muted" style={{ fontSize: "12.5px", padding: "6px 0" }}>No requirement with a deadline is assigned to you.</div>}
                {undated > 0 && <div className="hint mt-s">+ {undated} more assigned to you without a deadline - see each project's Requirements.</div>}
            </div>
        </div>
    );
}
