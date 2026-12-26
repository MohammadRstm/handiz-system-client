import { Link, useNavigate } from "react-router";
import { loadFailed } from "@/api/queryState";
import { useDomain } from "@/app/routing/domainContext";
import { ProjectTile } from "@/shared/components/Data/Bits";
import { KpiStrip } from "@/shared/components/Data/Kpi";
import { PageHead } from "@/shared/components/Data/Panel";
import Empty from "@/shared/components/Feedback/Empty";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { fmtDate } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import { clickable } from "@/shared/utils/clickable";
import { cx } from "@/shared/utils/cx";
import { spotProps, type ProtonSpot } from "@/shared/utils/protonSpot";
import { useHandedOut, type HandedOut, type HandedOutItem } from "./requirementsApi";

/** Where a piece of work stands, in the API's words: late, due soon, open or done. */
function StateTag({ item: i }: { item: HandedOutItem }) {
    if (i.state === "done") {
        return <span className="req-due"><Icon name="checkCircle" />Done{i.doneAt ? ` ${fmtDate(i.doneAt)}` : ""}{i.doneBy ? ` by ${i.doneBy}` : ""}</span>;
    }
    if (!i.deadline) return <span className="muted" style={{ fontSize: 12 }}>No deadline</span>;
    const late = i.state === "overdue" && i.daysLeft !== null ? ` · ${-i.daysLeft}d late` : "";
    const soon = i.state === "due_soon" && i.daysLeft !== null ? ` · ${i.daysLeft === 0 ? "today" : `${i.daysLeft}d`}` : "";
    return (
        <span className={cx("req-due", i.state === "overdue" && "overdue", i.state === "due_soon" && "soon")}>
            <Icon name="calendar" />{i.state === "overdue" ? "Overdue · " : "Due "}{fmtDate(i.deadline)}{late}{soon}
        </span>
    );
}

/** One piece of work handed out: what, on which project, who has it and where it stands; it opens the project's Requirements. */
function HandedOutRow({ item: i }: { item: HandedOutItem }) {
    const navigate = useNavigate();
    const domain = useDomain();
    return (
        <div className="req click" aria-label={i.text} {...clickable(() => navigate(`/${domain}/projects/${i.project.id}?tab=requirements`), "link")}>
            <ProjectTile icon={i.project.icon} tint={i.project.tint} size="sm" />
            <div className="grow" style={{ minWidth: 0 }}>
                <div className="req-text">{i.text}</div>
                <div className="req-meta">
                    <span>{i.project.title}</span>
                    <span className="muted">{i.assignees.map((a) => a.name).join(", ")}</span>
                </div>
            </div>
            <StateTag item={i} />
        </div>
    );
}

function Section({ title, items, spot }: { title: string; items: HandedOutItem[]; spot: ProtonSpot }) {
    if (!items.length) return null;
    return (
        <div className="panel mt" role="region" aria-label={title} {...spotProps(spot)}>
            <div className="panel-head"><div className="panel-title grow">{title}</div></div>
            <div className="panel-body" style={{ paddingTop: 2 }}>
                {items.map((i) => <HandedOutRow key={i.id} item={i} />)}
            </div>
        </div>
    );
}

function Work({ work: w }: { work: HandedOut }) {
    if (!w.items.length) {
        return (
            <div className="panel mt"><div className="panel-body">
                <Empty art="done" title="Nothing handed out" text="Requirements you add on a project and give to someone show here, with where each stands." />
            </div></div>
        );
    }
    const of = (state: HandedOutItem["state"]) => w.items.filter((i) => i.state === state);
    return (
        <>
            <Section title="Late" items={of("overdue")} spot="handed_out_late" />
            <Section title="Due soon" items={of("due_soon")} spot="handed_out_due_soon" />
            <Section title="Open" items={of("open")} spot="handed_out_open" />
            <Section title={`Done in the last ${w.days} days`} items={of("done")} spot="handed_out_done" />
        </>
    );
}

/**
 * The work the signed-in person handed out in this business: the requirements they added on projects and gave to
 * someone else, late first. The API orders, counts and dates every piece; this page only shows it.
 */
export default function HandedOutPage() {
    const domain = useDomain();
    const query = useHandedOut(domain);
    const w = query.data;
    const home = domain === "execution" ? "Dashboard" : "Overview";

    return (
        <div className="page">
            <PageHead
                crumbs={<><Link to={`/${domain}/overview`}>{home}</Link><Icon name="chevronRight" /><span>Handed out</span></>}
                title="Handed out"
                sub="Requirements you added on projects and gave to someone, late first." />

            {loadFailed(query) ? <div className="panel"><div className="panel-body"><LoadError error={query.error} retry={() => query.refetch()} what="the work you handed out" /></div></div> : (
                <KpiStrip spot="handed_out_figures" loading={!w} items={[
                    { key: "overdue", label: "Late", value: w?.overdue ?? "-", hint: "Past its deadline and not done." },
                    { key: "soon", label: "Due soon", value: w?.dueSoon ?? "-", hint: "Due within the next 7 days." },
                    { key: "open", label: "Open", value: w?.open ?? "-", hint: "Everything not done yet, late and due soon included." },
                    { key: "done", label: "Done lately", value: w?.done ?? "-", hint: `Done in the last ${w?.days ?? 14} days.` },
                ]} />
            )}

            {loadFailed(query) ? null : !w ? <div className="panel mt"><div className="panel-body"><SkeletonLines lines={6} /></div></div> : <Work work={w} />}
        </div>
    );
}
