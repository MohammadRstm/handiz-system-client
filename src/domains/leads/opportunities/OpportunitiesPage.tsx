import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { loadFailed } from "@/api/queryState";
import { P } from "@/app/permissions/codes";
import { usePermissions } from "@/app/permissions/usePermissions";
import SampleData from "@/demo/SampleData";
import Pager from "@/shared/components/Data-Tables/Pager";
import { KpiStrip } from "@/shared/components/Data/Kpi";
import Panel, { PageHead } from "@/shared/components/Data/Panel";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { ChipGroup, SearchInput } from "@/shared/components/Forms/Filters";
import Select from "@/shared/components/Forms/Select";
import { countryName } from "@/shared/format/phone";
import { fmtDate, fmtDateY } from "@/shared/format/time";
import useDebounce from "@/shared/hooks/useDebounce";
import { useUrlFlag } from "@/shared/hooks/useUrlFlag";
import Icon from "@/shared/icons/Icon";
import { clickable } from "@/shared/utils/clickable";
import OpportunityForm from "./OpportunityForm";
import {
    LOST_REASON, OPEN_STAGES, SOURCE, STAGE, useOpportunities, useOpportunityOwners, useOpportunitySummary,
    type Opportunities, type OpportunityRow, type OpportunitySource, type OpportunitySummary,
} from "./opportunitiesApi";

const PAGE_SIZE = 100;

type View = "open" | "late" | "unplanned" | "closed";

/**
 * The opportunity board (opportunity:view): the work the company is trying to win. The open ones stand in a column a
 * stage, the soonest next step first, one under the other on a phone; the closed ones are a list. At the top, how many
 * reached each stage this month.
 */
export default function OpportunitiesPage() {
    const navigate = useNavigate();
    const canManage = usePermissions().has(P.OPPORTUNITY_MANAGE);
    const [view, setView] = useState<View>("open");
    const [source, setSource] = useState<OpportunitySource | "all">("all");
    const [owner, setOwner] = useState("all");
    const [q, setQ] = useState("");
    const search = useDebounce({ value: q.trim(), debounceTimeMs: 250 });
    const [page, setPage] = useState(1);
    // a link (?new=1) opens the form
    const [adding, setAdding] = useUrlFlag("new");
    const top = useRef<HTMLDivElement>(null);
    const summary = useOpportunitySummary();
    const owners = useOpportunityOwners();
    const query = useOpportunities({
        show: view === "closed" ? "closed" : undefined,
        late: view === "late",
        withoutNextStep: view === "unplanned",
        source: source === "all" ? undefined : source,
        ownerId: owner === "all" ? undefined : Number(owner),
        search,
        page,
        pageSize: PAGE_SIZE,
    });
    const data = query.data;
    const filtered = source !== "all" || owner !== "all" || search !== "";
    const filter = <V,>(set: (v: V) => void) => (v: V) => { set(v); setPage(1); };
    const counts = summary.data;

    return (
        <div className="page">
            <PageHead title={<>Opportunities<SampleData /></>} sub="The work the company is trying to win: where each piece stands, who owns it, and what happens next."
                actions={canManage && <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}><Icon name="plus" />New opportunity</button>} />
            {loadFailed(summary) ? <LoadError error={summary.error} retry={() => summary.refetch()} what="the month's figures" /> : <Reached summary={counts} />}

            <Panel className="mt">
                <div ref={top} />
                <div className="filters">
                    <ChipGroup value={view} onChange={filter(setView)} aria-label="Show"
                        options={[
                            { value: "open", label: "Open", count: counts && OPEN_STAGES.reduce((sum, s) => sum + counts.open[s], 0) },
                            { value: "late", label: "Late", count: counts?.late },
                            { value: "unplanned", label: "No next step", count: counts?.withoutNextStep },
                            { value: "closed", label: "Won and lost" },
                        ]} />
                    <div className="grow" />
                    <SearchInput value={q} onChange={filter(setQ)} placeholder="Find an opportunity" width={200} />
                    <div style={{ width: 160 }}>
                        <Select className="select sm" aria-label="Owner" value={owner} onChange={filter(setOwner)}
                            options={[{ value: "all", label: "Every owner" }, ...(owners.data?.items ?? []).map((o) => ({ value: String(o.id), label: o.name }))]} />
                    </div>
                    <div style={{ width: 160 }}>
                        <Select className="select sm" aria-label="How it was found" value={source} onChange={filter(setSource)}
                            options={[{ value: "all" as const, label: "Every source" }, ...(Object.keys(SOURCE) as OpportunitySource[]).map((s) => ({ value: s, label: SOURCE[s] }))]} />
                    </div>
                </div>
                {loadFailed(query) ? <LoadError error={query.error} retry={() => query.refetch()} what="the opportunities" />
                    : !data ? <SkeletonLines lines={6} />
                        : data.items.length === 0 ? <p className="muted">{emptyText(view, filtered)}</p>
                            : (
                                <div style={{ opacity: query.isPlaceholderData ? 0.6 : 1 }}>
                                    {view === "closed" ? <Closed items={data.items} /> : <Board data={data} />}
                                </div>
                            )}
                {data && <Pager page={page} pageSize={PAGE_SIZE} total={data.total} onPage={setPage} anchor={top} />}
            </Panel>
            {adding && canManage && <OpportunityForm onClose={(saved) => (saved ? navigate(`/leads/opportunities/${saved.summary.id}`) : setAdding(false))} />}
        </div>
    );
}

function emptyText(view: View, filtered: boolean): string {
    if (filtered) return "No opportunity matches.";
    if (view === "late") return "Nothing is late.";
    if (view === "unplanned") return "Every open opportunity has a next step.";
    if (view === "closed") return "Nothing has been won or lost yet.";
    return "No open opportunities yet. Make one from a lead, an enquiry or an ad lead, or add one by hand.";
}

/** How many reached each stage since the month began: the API counts an opportunity once for each. */
function Reached({ summary }: { summary: OpportunitySummary | undefined }) {
    const reached = summary?.reachedThisMonth;
    const since = summary ? `Opportunities that moved forward to this stage since ${fmtDate(summary.monthStart)}, each counted once.` : undefined;
    return (
        <KpiStrip loading={!reached} items={[
            { key: "contacted", label: "Contacted this month", value: reached?.contacted, hint: since },
            { key: "meeting", label: "Meetings this month", value: reached?.meeting, hint: since },
            { key: "proposal", label: "Proposals this month", value: reached?.proposal, hint: since },
            { key: "won", label: "Won this month", value: reached?.won, hint: since },
        ]} />
    );
}

/** A column for each open stage. The styles put them two by two, then one under the other, as the screen narrows. */
function Board({ data }: { data: Opportunities }) {
    // a second page would leave a column's count short, so the columns then have none
    const whole = data.total <= PAGE_SIZE;
    return (
        <div className="grid g-4" style={{ alignItems: "start" }}>
            {OPEN_STAGES.map((stage) => {
                const items = data.items.filter((o) => o.stage === stage);
                return (
                    <section key={stage} className="opp-column" aria-label={STAGE[stage].label}>
                        <h2 className="opp-column-title" title={STAGE[stage].hint}>{STAGE[stage].label}{whole && <span className="muted">{items.length}</span>}</h2>
                        {items.length === 0 ? <p className="muted">None</p> : <ul>{items.map((o) => <li key={o.id}><Card opportunity={o} /></li>)}</ul>}
                    </section>
                );
            })}
        </div>
    );
}

function Card({ opportunity: o }: { opportunity: OpportunityRow }) {
    return (
        <Link className="opp-card" to={`/leads/opportunities/${o.id}`}>
            <span className="opp-card-company" dir="auto">{o.organisation}</span>
            <span dir="auto">{o.name}</span>
            {(o.city || o.market) && <span className="muted">{placeOf(o)}</span>}
            <span className="opp-card-next">
                {o.nextStep ? <span dir="auto">{o.nextStep}</span> : <span className="badge badge-hold">No next step</span>}
                {o.nextStepOn && (o.late ? <span className="badge badge-removed">Late, {fmtDate(o.nextStepOn)}</span> : <span className="muted nowrap">{fmtDate(o.nextStepOn)}</span>)}
            </span>
            <span className="muted">{o.owner.name}</span>
        </Link>
    );
}

const placeOf = (o: Pick<OpportunityRow, "city" | "market">) => [o.city, o.market && countryName(o.market)].filter(Boolean).join(", ");

/** The won and lost ones, the last closed first, with why a lost one was. */
function Closed({ items }: { items: OpportunityRow[] }) {
    const navigate = useNavigate();
    return (
        <div className="tbl-wrap">
            <table className="tbl tbl-min">
                <thead><tr><th>Company</th><th>The work</th><th>Result</th><th>Owner</th><th>Closed</th></tr></thead>
                <tbody>
                    {items.map((o) => (
                        <tr key={o.id} className="click" {...clickable(() => navigate(`/leads/opportunities/${o.id}`))}>
                            <td dir="auto">{o.organisation}</td>
                            <td dir="auto">{o.name}</td>
                            <td>
                                <span className={STAGE[o.stage].badge}>{STAGE[o.stage].label}</span>
                                {o.lostReason && <div className="muted" style={{ fontSize: 12 }}>{LOST_REASON[o.lostReason]}</div>}
                            </td>
                            <td className="nowrap">{o.owner.name}</td>
                            <td className="nowrap">{o.closedAt ? fmtDateY(o.closedAt) : "–"}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
