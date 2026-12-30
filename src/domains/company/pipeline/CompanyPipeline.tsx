import { Link } from "react-router";
import { loadFailed } from "@/api/queryState";
import { BasisNote, ProjectLink } from "@/domains/shared/finance/insights/InsightParts";
import { LEAD_LABEL, LEAD_STATUS } from "@/domains/leads/leadSearchApi";
import { OPEN_STAGES, STAGE } from "@/domains/leads/opportunities/opportunitiesApi";
import { Kpi } from "@/shared/components/Data/Kpi";
import { Money } from "@/shared/components/Data/Money";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { money } from "@/shared/format/money";
import { fmtDate } from "@/shared/format/time";
import { usePipeline, type Pipeline, type PipelineBusiness } from "./pipelineApi";

const BUSINESS: Record<string, string> = { design: "Design", execution: "Execution" };

/** The leads worth a look, shortlisted first, then the soonest deadline: no money, as leads have none. */
function Leads({ p }: { p: Pipeline }) {
    const leads = p.leads;
    if (!leads) return null;
    return (
        <div className="panel">
            <div className="panel-head">
                <div>
                    <div className="panel-title">Leads</div>
                    <div className="panel-sub">From Lead Search: shortlisted, and new ones that qualify. A lead carries no money.</div>
                </div>
            </div>
            <div className="panel-body">
                {leads.top.length === 0 ? <p className="muted">No lead is waiting for an answer.</p> : (
                    <div className="tbl-wrap">
                        <table className="tbl tbl-min-sm" aria-label="Leads">
                            <thead><tr><th>Organisation</th><th>Status</th><th>Label</th><th>Deadline</th></tr></thead>
                            <tbody>
                                {leads.top.map((l) => (
                                    <tr key={l.id}>
                                        <td>
                                            <Link to={`/leads/leads/${l.id}`} style={{ fontWeight: 600 }}>{l.organisation ?? "A private person"}</Link>
                                            {l.existingClient && <span className="badge" style={{ marginLeft: 6 }}>An existing client</span>}
                                        </td>
                                        <td><span className={LEAD_STATUS[l.status].badge}>{LEAD_STATUS[l.status].label}</span></td>
                                        <td>{LEAD_LABEL[l.label].label}</td>
                                        <td className="nowrap">{l.deadline ? fmtDate(l.deadline) : <span className="muted">None given</span>}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}

/** The open opportunities by stage, as the board counts them: no money, as the board has none. */
function Opportunities({ p }: { p: Pipeline }) {
    const board = p.opportunities;
    if (!board) return null;
    return (
        <div className="panel">
            <div className="panel-head">
                <div className="grow">
                    <div className="panel-title">Opportunities</div>
                    <div className="panel-sub">The work the company is trying to win, by stage. One made from a lead can be among the leads too.</div>
                </div>
                <div className="panel-tools"><Link className="btn btn-sm" to="/leads/opportunities">Open the board</Link></div>
            </div>
            <div className="panel-body">
                {board.open === 0 ? <p className="muted">No opportunity is open.</p> : (
                    <div className="kpis">
                        {OPEN_STAGES.map((stage) => <Kpi key={stage} label={STAGE[stage].label} value={board[stage]} />)}
                    </div>
                )}
            </div>
        </div>
    );
}

/** Prices sent and not agreed: Execution's client BOQs and VOs, the longest waiting first when they need chasing. */
function Quotes({ b, chaseDays }: { b: PipelineBusiness; chaseDays: number }) {
    if (b.quoted.items.length === 0) return <p className="muted">No price is waiting for the client's answer.</p>;
    return (
        <div className="tbl-wrap">
            <table className="tbl tbl-min-sm" aria-label={`${BUSINESS[b.domain] ?? b.domain} prices sent`}>
                <thead>
                    <tr><th>Site</th><th>Sent</th><th className="r">Revenue, before TVA</th><th className="r">Client total</th><th>Waiting</th></tr>
                </thead>
                <tbody>
                    {b.quoted.items.map((q) => (
                        <tr key={q.boqId}>
                            <td>
                                <ProjectLink domain="execution" id={q.projectId} title={q.projectTitle} query="part=boqs" />
                                <div className="muted" style={{ fontSize: 12 }}>{q.kind === "vo" ? "Variation order" : "Client BOQ"} {q.number ?? ""}: {q.title}</div>
                            </td>
                            <td className="nowrap">{fmtDate(q.lastSentOn)}</td>
                            <td className="r mono"><Money value={q.revenue} /></td>
                            <td className="r mono"><Money value={q.clientTotal} /></td>
                            <td className="nowrap">
                                {q.daysWaiting === 1 ? "1 day" : `${q.daysWaiting} days`}
                                {q.chase && <span className="badge badge-hold" style={{ marginLeft: 6 }} title={`Waiting ${chaseDays} days or more`}>Chase</span>}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

/** One business: what is quoted, the sites with no price, and agreed work still to invoice or be paid. */
function Business({ b, p }: { b: PipelineBusiness; p: Pipeline }) {
    const a = b.agreed;
    const name = BUSINESS[b.domain] ?? b.domain;
    return (
        <div className="panel">
            <div className="panel-head">
                <div>
                    <div className="panel-title">{name}</div>
                    <div className="panel-sub">
                        {b.domain === "execution" ? "Prices sent are not work won until the client agrees." : "Design's price is agreed when the project is set up, so it has no quotes."}
                    </div>
                </div>
            </div>
            <div className="panel-body">
                <div className="kpis">
                    {b.domain === "execution" && (
                        <Kpi label="Prices sent, not agreed" value={<Money short value={b.quoted.revenue} />}
                            sub={`${b.quoted.count} waiting, ${b.quoted.toChase} to chase. Before TVA`} />
                    )}
                    <Kpi label="Agreed, not yet invoiced" value={<Money short value={a.toBill} />} sub={`${a.openProjects} open projects. TVA included`} />
                    <Kpi label="Invoiced, not yet paid" value={<Money short value={a.outstanding} />} sub={`overdue: ${money.fmt(a.overdue)}`} />
                    <Kpi label={`Due within ${p.dueSoonDays} days`} value={<Money short value={a.dueSoon} />} sub="not yet overdue" />
                </div>
                {b.domain === "execution" && (
                    <>
                        <div className="fu-section-title mt">Prices sent</div>
                        <Quotes b={b} chaseDays={p.chaseQuoteDays} />
                        {b.unpriced.length > 0 && (
                            <>
                                <div className="fu-section-title mt">Sites with no price yet</div>
                                <ul style={{ listStyle: "none", padding: 0, margin: "6px 0 0", display: "grid", gap: 4 }}>
                                    {b.unpriced.map((u) => (
                                        <li key={u.projectId}>
                                            <ProjectLink domain="execution" id={u.projectId} title={u.title} query="part=boqs" />
                                            {u.clientName && <span className="muted"> for {u.clientName}</span>}
                                        </li>
                                    ))}
                                </ul>
                            </>
                        )}
                    </>
                )}
                {a.topToBill.length > 0 && (
                    <>
                        <div className="fu-section-title mt">Most left to invoice</div>
                        <div className="tbl-wrap">
                            <table className="tbl tbl-min-sm" aria-label={`${name} left to invoice`}>
                                <thead><tr><th>Project</th><th className="r">Left to invoice</th><th className="r">Unpaid</th><th className="r">Overdue</th></tr></thead>
                                <tbody>
                                    {a.topToBill.map((t) => (
                                        <tr key={t.projectId}>
                                            <td>
                                                <ProjectLink domain={b.domain === "execution" ? "execution" : "design"} id={t.projectId} title={t.title} query="tab=insights" />
                                                {t.clientName && <div className="muted" style={{ fontSize: 12 }}>{t.clientName}</div>}
                                            </td>
                                            <td className="r mono"><Money value={t.toBill} /></td>
                                            <td className="r mono"><Money value={t.outstanding} /></td>
                                            <td className="r mono"><Money value={t.overdue} /></td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}

/**
 * The company's pipeline: the work coming in, from a lead to the money owed. Every figure is the API's. Quotes are kept
 * apart from money expected: a price sent is not work won.
 */
export default function CompanyPipeline() {
    const pipeline = usePipeline();
    const p = pipeline.data;

    if (loadFailed(pipeline)) {
        return <div className="panel"><div className="panel-body"><LoadError error={pipeline.error} retry={() => pipeline.refetch()} what="the pipeline" /></div></div>;
    }
    if (!p) return <div className="panel"><div className="panel-body"><SkeletonLines lines={6} /></div></div>;

    const t = p.totals;
    return (
        <div className="grid">
            <div className="panel">
                <div className="panel-head">
                    <div>
                        <div className="panel-title">The pipeline today</div>
                        <div className="panel-sub">In USD. Prices sent leave TVA out; what is billed includes it, as clients pay it.</div>
                    </div>
                </div>
                <div className="panel-body">
                    <div className="kpis">
                        {p.leads && <Kpi label="Leads to answer" value={p.leads.shortlisted + p.leads.newQualified}
                            sub={`${p.leads.shortlisted} shortlisted, ${p.leads.deadlineSoon} closing within ${p.dueSoonDays} days`} />}
                        {p.opportunities && <Kpi label="Open opportunities" value={p.opportunities.open}
                            sub={`${p.opportunities.late} late, ${p.opportunities.withoutNextStep} with no next step`} />}
                        <Kpi label="Prices sent, not agreed" value={<Money short value={t.quotedRevenue} />} sub={`${t.quotesToChase} to chase. Before TVA`} />
                        <Kpi label="Agreed, not yet invoiced" value={<Money short value={t.toBill} />} sub="TVA included" />
                        <Kpi label="Invoiced, not yet paid" value={<Money short value={t.outstanding} />} sub={`overdue: ${money.fmt(t.overdue)}`} />
                    </div>
                </div>
            </div>
            <Leads p={p} />
            <Opportunities p={p} />
            {p.businesses.map((b) => <Business key={b.domain} b={b} p={p} />)}
            <BasisNote basis={p.basis} label="How the pipeline is worked out" />
        </div>
    );
}
