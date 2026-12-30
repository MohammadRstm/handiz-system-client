import { useState, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { P } from "@/app/permissions/codes";
import type { Domain } from "@/app/permissions/permissions";
import { usePermissions } from "@/app/permissions/usePermissions";
import { AREAS } from "@/app/routing/areas";
import { domainHome } from "@/app/routing/home";
import Board, { BoardButton } from "@/shared/components/Board/Board";
import { Kpi } from "@/shared/components/Data/Kpi";
import { CostRow, MixedCurrency, Money } from "@/shared/components/Data/Money";
import Tabs from "@/shared/components/Data/Tabs";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { money } from "@/shared/format/money";
import { companyToday, daysBetween, fmtNumber } from "@/shared/format/time";
import { DAYS, linkedDays, useLinkedChoice } from "@/shared/hooks/useLinkedChoice";
import Icon from "@/shared/icons/Icon";
import { cx } from "@/shared/utils/cx";
import { useOnScreen } from "@/shared/utils/protonScreen";
import TeamsSettings from "../shared/settings/TeamsSettings";
import { useCompanyOverview, type CompanyOverview } from "./companyApi";
import { choiceOf, companyPeriod, lastChoice, rememberChoice, type PeriodChoice } from "./companyPeriod";
import PeriodBar from "./PeriodBar";
import CompanyForecast from "./forecast/CompanyForecast";
import CompanyPipeline from "./pipeline/CompanyPipeline";
import CompanyPeople from "./people/CompanyPeople";
import { MeetingsBoard } from "../shared/meetings/Meetings";
import { loadFailed } from "@/api/queryState";
import HelpHint from "@/domains/shared/help/HelpHint";
import type { IconName } from "@/shared/icons/icons";

/** One amount per currency (costs come per source: materials, labour, expenses). */
const merged = (amounts: { currency: string; amount: number }[]) =>
    [...amounts.reduce((m, a) => m.set(a.currency, (m.get(a.currency) ?? 0) + a.amount), new Map<string, number>())].map(([currency, amount]) => ({ currency, amount }));

type DomainFigures = CompanyOverview["domains"][number];
type Tab = "overview" | "forecast" | "pipeline" | "people" | "teams" | "meetings";

const SUBS: Record<Exclude<Tab, "overview">, string> = {
    forecast: "The company's cash this month and the months ahead, in three cases",
    pipeline: "The work coming in: leads, opportunities, prices sent, agreed work to invoice and money owed",
    people: "Everyone in Design, Execution and above them",
    teams: "The departments of both businesses",
    meetings: "General meetings, and the meetings of both businesses' projects",
};

function Line({ label, value, strong, rule, sub, tone }: { label: string; value: number; strong?: boolean; rule?: boolean; sub?: boolean; tone?: "auto" }) {
    return (
        <div className={cx("co-line", strong && "strong", rule && "rule", sub && "sub")}>
            <span>{label}</span>
            <b className="mono"><Money value={value} tone={tone ?? ""} /></b>
        </div>
    );
}

/**
 * Both businesses and what the company keeps, over one window (the prototype's P.CompanyOverview). Each
 * business earns its own profit; the company's expenses belong to neither, so they come out once, here.
 * Its People and Teams tabs are the API's: the prototype had a fixed staff and fixed teams.
 */
export default function CompanyOverviewPage() {
    const permissions = usePermissions();
    const [params, setParams] = useSearchParams();
    const tabs: { key: Tab; label: string; icon: IconName }[] = [
        { key: "overview", label: "Overview", icon: "overview" },
        // the cash ahead reads the money, so only those who see it get the tab
        ...(permissions.has(P.FINANCIAL_VIEW) ? [{ key: "forecast" as const, label: "Forecast", icon: "trendUp" as const }] : []),
        ...(permissions.has(P.FINANCIAL_VIEW) ? [{ key: "pipeline" as const, label: "Pipeline", icon: "filter" as const }] : []),
        ...(permissions.has(P.EMPLOYEE_VIEW) ? [{ key: "people" as const, label: "People", icon: "people" as const }] : []),
        { key: "teams", label: "Departments", icon: "building" },
        ...(permissions.has(P.MEETING_MANAGE) ? [{ key: "meetings" as const, label: "Meetings", icon: "calendar" as const }] : []),
    ];
    const requested = params.get("tab");
    const tab = tabs.find((t) => t.key === requested)?.key ?? "overview";
    useOnScreen({ companyTab: tab });
    const open = (next: Tab) => {
        if (next === "overview") params.delete("tab");
        else params.set("tab", next);
        setParams(params, { replace: true });
    };

    return (
        <div className="page">
            {tab === "overview" ? <Figures tabs={<Tabs value={tab} onChange={open} items={tabs} />} /> : (
                <>
                    <div className="page-head">
                        <div>
                            <h1 className="page-title">Company overview</h1>
                            <div className="page-sub">{SUBS[tab]}</div>
                        </div>
                    </div>
                    <Tabs value={tab} onChange={open} items={tabs} />
                    {tab === "forecast" ? <CompanyForecast /> : tab === "pipeline" ? <CompanyPipeline /> : tab === "people" ? <CompanyPeople /> : tab === "meetings" ? <MeetingsBoard domain={null} newButton /> : (
                        <div className="grid g-2">
                            <TeamsSettings domain="design" named />
                            <TeamsSettings domain="execution" named />
                        </div>
                    )}
                </>
            )}
        </div>
    );
}

/** The overview tab: the period, the company's result and each business's figures. */
function Figures({ tabs }: { tabs: ReactNode }) {
    const navigate = useNavigate();
    const permissions = usePermissions();
    const [editing, setEditing] = useState(false);
    // the expenses' parts are folded away every time the page opens, and aren't remembered
    const [expensesOpen, setExpensesOpen] = useState(false);
    const today = companyToday();
    // a window the link names (?from=&to=) isn't remembered: only what is picked here is
    const [choice, setChoice] = useLinkedChoice<PeriodChoice>(DAYS, (link) => {
        const linked = linkedDays(link);
        return linked && choiceOf(linked, today);
    }, lastChoice);
    const period = companyPeriod(choice, today);
    useOnScreen({ from: period.from, to: period.to });
    const overview = useCompanyOverview({ from: period.from, to: period.to });
    const t = overview.data;
    const days = Math.max(1, daysBetween(period.from, period.to) + 1);
    const choose = (next: PeriodChoice) => { rememberChoice(next); setChoice(next); };
    const label = (d: string) => AREAS[d as Domain]?.label ?? d;

    const keeps = (
        <div className="panel">
            <div className="panel-head">
                <div>
                    <div className="panel-title">
                        What the company keeps
                        <HelpHint article="company-figures" label="what the company keeps">Both businesses' profit, minus the company's expenses (recurring and one-off expenses, fixed salaries, paid leave and the overtime premium) for the period.</HelpHint>
                    </div>
                    <div className="panel-sub">{period.label}. Each business earns its own profit. The company's expenses (recurring and one-off expenses, fixed salaries, paid leave and the overtime premium) belong to no project, so they come out once, here.</div>
                </div>
            </div>
            <div className="panel-body">
                {!t ? <SkeletonLines lines={5} /> : (
                    <div className="co-sheet">
                        {t.domains.map((d) => <Line key={d.domain} label={`${label(d.domain)} profit`} value={d.profit} tone="auto" />)}
                        <Line label="Combined" value={t.grossProfit} rule />
                        <div className="co-line">
                            <button type="button" className="co-toggle" aria-expanded={expensesOpen} aria-controls="co-expenses-lines"
                                aria-label={`${expensesOpen ? "Hide" : "Show"} what the expenses are made of`} onClick={() => setExpensesOpen((o) => !o)}>
                                <span className="co-chev"><Icon name="chevronRight" /></span>
                                <span>Expenses</span>
                            </button>
                            <b className="mono"><Money value={-t.expenses} /></b>
                        </div>
                        <div id="co-expenses-lines" className="co-sub" hidden={!expensesOpen}>
                            <Line sub label="Recurring company expenses" value={-t.overhead} />
                            <Line sub label="One-off expenses" value={-t.oneOffExpenses} />
                            <Line sub label="Fixed salaries" value={-t.fixedSalaries} />
                            <Line sub label="Paid leave" value={-t.paidLeave} />
                            <Line sub label="Overtime premium" value={-t.overtimePremium} />
                            {(t.advanceWriteOffs ?? 0) > 0 && <Line sub label="Advances written off" value={-t.advanceWriteOffs} />}
                            {(t.advertising ?? 0) > 0 && <Line sub label="Advertising" value={-t.advertising} />}
                            {(t.aiMedia ?? 0) > 0 && <Line sub label="AI media (Higgsfield)" value={-t.aiMedia} />}
                        </div>
                        <Line label="Company net profit" value={t.netProfit} strong tone="auto" />
                    </div>
                )}
                {t && t.unconvertedOverhead.length > 0 && <div className="mt-s"><MixedCurrency amounts={t.unconvertedOverhead.map((u) => ({ currency: u.currency, amount: u.total }))} /></div>}
                {t && t.unconvertedOneOffExpenses.length > 0 && <div className="mt-s"><MixedCurrency amounts={t.unconvertedOneOffExpenses.map((u) => ({ currency: u.currency, amount: u.total }))} /></div>}
                {t && t.unconvertedFixedSalaries.length > 0 && <div className="mt-s"><MixedCurrency amounts={t.unconvertedFixedSalaries.map((u) => ({ currency: u.currency, amount: u.total }))} /></div>}
                {t && t.unconvertedPaidLeave.length > 0 && <div className="mt-s"><MixedCurrency amounts={t.unconvertedPaidLeave.map((u) => ({ currency: u.currency, amount: u.total }))} /></div>}
                {t && t.unconvertedOvertimePremium.length > 0 && <div className="mt-s"><MixedCurrency amounts={t.unconvertedOvertimePremium.map((u) => ({ currency: u.currency, amount: u.total }))} /></div>}
                {t && (t.unconvertedAdvanceWriteOffs ?? []).length > 0 && <div className="mt-s"><MixedCurrency amounts={t.unconvertedAdvanceWriteOffs.map((u) => ({ currency: u.currency, amount: u.total }))} /></div>}
                {t && (t.unconvertedAdvertising ?? []).length > 0 && <div className="mt-s"><MixedCurrency amounts={t.unconvertedAdvertising.map((u) => ({ currency: u.currency, amount: u.total }))} /></div>}
                <p className="hint mt">
                    Revenue is the money received from clients in this window, on the day it arrived; costs are the labour, expenses, site expenses and site labour dated inside it.
                    Company expenses are the monthly pool of subscriptions and running costs, counted day by day for the {days} day{days === 1 ? "" : "s"} shown
                    - never charged to a project or a client. One-off expenses are costs paid once, such as a refrigerator or a repair, counted in full on the day they were spent. Fixed salaries are the pay of everyone who logs no hours (admins, super admins and site staff), so no project carries it: they are counted the same way.
                    Paid leave is what Design staff were paid for paid time off, which no project carries either.
                    The overtime premium is what salaries paid for overtime past the month's threshold, beyond the hourly rate their projects carry those hours at.
                    Advances written off are salary advances nobody paid back, counted on the day each was written off.
                    Advertising is what the company's Facebook and Instagram ads spent, each day at that day's rate; no project carries it.
                    AI media is what Higgsfield charged for the videos and pictures made for social posts, each job on the day it was asked for; no project carries it either.
                    Everyone else's pay is already in the businesses' costs, through the hours they log.
                </p>
            </div>
        </div>
    );
    const across = (
        <div className="panel">
            <div className="panel-head"><div><div className="panel-title">Across both</div><div className="panel-sub">{period.label}</div></div></div>
            <div className="panel-body">
                {!t ? <SkeletonLines lines={6} /> : (
                    <>
                        <CostRow label="Revenue" value={money.fmt(t.revenue)} />
                        <CostRow label="Cost" value={money.fmt(t.cost)} />
                        {/* amounts in a currency with no rate on their day are left out of the totals, and said here */}
                        {t.domains.some((d) => d.unconvertedCosts.length > 0) && <div className="mt-s"><MixedCurrency amounts={merged(t.domains.flatMap((d) => d.unconvertedCosts))} /></div>}
                        <CostRow label="Invoiced" value={money.fmt(t.invoiced)} />
                        {t.unconvertedInvoices.length > 0 && <div className="mt-s"><MixedCurrency amounts={t.unconvertedInvoices} /></div>}
                        <CostRow label="Collected" value={money.fmt(t.collected)} />
                        <CostRow label="Outstanding today" value={money.fmt(t.outstanding)} />
                        <CostRow label="Projects with activity" value={fmtNumber(t.projectsWithActivity)} />
                        <CostRow label="Clients served" value={fmtNumber(t.clientsServed)} />
                    </>
                )}
            </div>
        </div>
    );
    const business = (d: DomainFigures) => {
        const area = AREAS[d.domain as Domain];
        return (
            <div className="panel">
                <div className="panel-head">
                    <div>
                        <div className="panel-title row" style={{ gap: 8 }}><span className="launch-ic sm"><Icon name={area.icon} /></span>{area.label}</div>
                        <div className="panel-sub">{area.tagline} · {period.label}</div>
                    </div>
                    {permissions.canSeeDomain(d.domain as Domain) && (
                        <div className="panel-tools"><button className="btn btn-sm" onClick={() => navigate(domainHome(permissions, d.domain as Domain))}>Manage</button></div>
                    )}
                </div>
                <div className="panel-body">
                    <div className="kpis">
                        <Kpi label="Revenue" value={<Money short value={d.revenue} />} />
                        <Kpi label="Cost" value={<Money short value={d.cost} />} />
                        <Kpi label="Profit" value={<Money short value={d.profit} />} sub={d.margin != null ? `${money.pct(d.margin)} margin` : "-"} />
                    </div>
                    {d.unconvertedCosts.length > 0 && <div className="mt-s"><MixedCurrency amounts={merged(d.unconvertedCosts)} /></div>}
                    <div className="kpis" style={{ marginTop: 10 }}>
                        <Kpi label="Projects" value={fmtNumber(d.projectsWithActivity)} sub={`with activity · ${d.activeProjects} active now`} />
                        <Kpi label="People" value={fmtNumber(d.people)} sub={d.tracksHours ? `${d.loggers} logged work` : "hours not tracked"} />
                        <Kpi label="Clients" value={fmtNumber(d.clientsServed)} sub={`served · ${d.allClients} in total`} />
                    </div>
                    <div className="kpis" style={{ marginTop: 10 }}>
                        <Kpi label="Invoiced" value={<Money short value={d.invoiced} />} />
                        <Kpi label="Collected" value={<Money short value={d.collected} />} />
                        <Kpi label="Outstanding" value={<Money short value={d.outstanding} />} sub="today" />
                    </div>
                    {d.unconvertedInvoices.length > 0 && <div className="mt-s"><MixedCurrency amounts={d.unconvertedInvoices} /></div>}
                </div>
            </div>
        );
    };

    return (
        <>
            <div className="page-head">
                <div>
                    <h1 className="page-title">Company overview</h1>
                    <div className="page-sub">Design and Execution together · {period.label}</div>
                </div>
                <div className="page-actions">
                    <BoardButton editing={editing} onToggle={() => setEditing((e) => !e)} />
                    <button className="btn" onClick={() => navigate("/company")}><Icon name="home" />Home</button>
                </div>
            </div>

            {tabs}
            <PeriodBar choice={choice} period={period} onChange={choose} />

            <div className="mt">
                {loadFailed(overview) ? <div className="panel"><div className="panel-body"><LoadError error={overview.error} retry={() => overview.refetch()} what="the company's figures" /></div></div> : (
                    <Board id="company-overview" editing={editing} onDone={() => setEditing(false)} cards={[
                        { key: "keeps", label: "What the company keeps", span: 8, node: keeps, spot: "company_keeps" },
                        { key: "across", label: "Across both", span: 4, node: across, spot: "company_across" },
                        ...(t?.domains ?? []).map((d) => ({
                            key: d.domain, label: label(d.domain), span: 6, node: business(d),
                            spot: d.domain === "design" ? "company_design" as const : d.domain === "execution" ? "company_execution" as const : undefined,
                        })),
                    ]} />
                )}
            </div>
        </>
    );
}
