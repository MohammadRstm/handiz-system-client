import { useSearchParams } from "react-router";
import { downloadFile } from "@/api/download";
import { errorMessage } from "@/api/errors";
import { P } from "@/app/permissions/codes";
import type { Domain } from "@/app/permissions/permissions";
import { usePermissions } from "@/app/permissions/usePermissions";
import { useDomain } from "@/app/routing/domainContext";
import { KpiStrip } from "@/shared/components/Data/Kpi";
import { PageHead } from "@/shared/components/Data/Panel";
import Tabs from "@/shared/components/Data/Tabs";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { toast } from "@/shared/components/Feedback/toast";
import DaysInput from "@/shared/components/Forms/DaysInput";
import { Segmented } from "@/shared/components/Forms/Filters";
import { Money } from "@/shared/components/Data/Money";
import { money } from "@/shared/format/money";
import { daysLabel, quarterLabel, quarterOf, quarterStart } from "@/shared/format/periods";
import { addDays, companyToday, daysBetween, fmtMonthY, fmtNumber } from "@/shared/format/time";
import { DAYS, linkedDays, useLinkedChoice, type Days } from "@/shared/hooks/useLinkedChoice";
import Icon from "@/shared/icons/Icon";
import { useOnScreen } from "@/shared/utils/protonScreen";
import type { ProtonSpotFigure } from "@/shared/utils/protonSpot";
import BillingModalHost from "../../shared/billing/BillingModalHost";
import BillingTab from "../../shared/billing/BillingTab";
import { useInvoices } from "../../shared/billing/billingApi";
import { costPartsOf, costWords, type CostPart } from "../../shared/finance/costParts";
import { useFinanceCosts, useFinanceOverview } from "../../shared/finance/financeApi";
import DomainInsightsTab from "../../shared/finance/insights/DomainInsightsTab";
import { useProjects } from "../../shared/projects/projectsApi";
import { ClientsTab, CostsTab, OverviewTab, ProjectsTab, type Failure, type Tile } from "./FinanceTabs";
import HelpHint from "@/domains/shared/help/HelpHint";

type PeriodKey = "month" | "quarter" | "year" | "all" | "custom";
type Tab = "overview" | "projects" | "clients" | "billing" | "costs" | "insights";
const TABS: Tab[] = ["overview", "projects", "clients", "billing", "costs", "insights"];

/** "All time" asks from a day before any project; the API's own default is this quarter. */
const ALL_TIME = "2000-01-01";
/** The periods with a button of their own; any other days are a custom one. */
const PRESETS = ["month", "quarter", "year", "all"] as const;

/** A site's costs by the names Proton points at figures with: its expenses are the site's, its labour the ground labour. */
const SITE_FIGURES: Partial<Record<CostPart["key"], ProtonSpotFigure>> = { materials: "expenses", groundLabour: "labour" };

// a load that failed with nothing to show; a failed refresh keeps the figures it had
const failureOf = (q: { isError: boolean; data?: unknown; error: unknown; refetch: () => unknown }): Failure =>
    q.isError && !q.data ? { error: q.error, retry: () => void q.refetch() } : null;

/** Each period's days, how it reads in the page's words, and how many months its trend goes back. `option`: its button, when that says it differently. */
function periodsOf(today: string, days: Days): Record<PeriodKey, { option?: string; label: string; from: string; to: string; months: number }> {
    const { year, quarter } = quarterOf(today);
    return {
        month: { option: "This month", label: fmtMonthY(today), from: `${today.slice(0, 7)}-01`, to: today, months: 1 },
        quarter: { label: quarterLabel(year, quarter), from: quarterStart(year, quarter), to: today, months: 3 },
        year: { label: String(year), from: `${year}-01-01`, to: today, months: +today.slice(5, 7) },
        all: { label: "All time", from: ALL_TIME, to: today, months: 13 },
        custom: { option: "Custom", label: daysLabel(days.from, days.to, today), ...days, months: Math.ceil((daysBetween(days.from, days.to) + 1) / 31) },
    };
}

/** Revenue, cost and profit across a domain's projects (the prototype's P.AdminFinancials), for Design and Execution alike. */
export default function FinancialsRoute() {
    const domain = useDomain();
    return <FinancialsPage key={domain} domain={domain} />;
}

function FinancialsPage({ domain }: { domain: Domain }) {
    const [params, setParams] = useSearchParams();
    const requested = params.get("tab") as Tab | null;
    const tab: Tab = requested && TABS.includes(requested) ? requested : "overview";
    const setTab = (t: Tab) => { params.set("tab", t); setParams(params, { replace: true }); };
    const today = companyToday();
    // the days of a custom period are the last 30 until someone picks others, or the link names some
    const [{ key: periodKey, days }, choose] = useLinkedChoice<{ key: PeriodKey; days: Days }>(DAYS, (link) => {
        const linked = linkedDays(link);
        const known = linked && periodsOf(today, linked);
        return known && { key: PRESETS.find((k) => known[k].from === linked.from && known[k].to === linked.to) ?? "custom", days: linked };
    }, { key: "year", days: { from: addDays(today, -29), to: today } });
    const periods = periodsOf(today, days);
    const period = periods[periodKey];
    const range = { from: period.from, to: period.to };
    // billing and the insights are how things stand today, whatever the period
    useOnScreen({ tab, ...(tab === "billing" || tab === "insights" ? {} : range) });

    const { summary, monthly, projects, clients } = useFinanceOverview(domain, { ...range, months: Math.max(4, Math.min(13, period.months)) }, true);
    const costs = useFinanceCosts(domain, range, tab === "costs");
    const invoiceCount = useInvoices({ domain, pageSize: 1 }).data?.totalCount;
    const tiles = new Map<number, Tile>((useProjects({ domain, pageSize: 100 }, usePermissions().has(P.PROJECT_VIEW)).data?.items ?? []).map((p) => [p.id, { icon: p.icon, tint: p.tint, photo: p.photoFileId }]));
    const s = summary.data;
    // Design spends on its employees' hours and expenses; a site on site expenses and ground labour
    const costTiles = domain === "design"
        ? [
            { key: "labour", figure: "labour" as const, label: "Employee labour", value: <Money short value={s?.cost.labour ?? 0} />, sub: <span>{fmtNumber(Math.round((s?.labourMinutes ?? 0) / 60))} hours logged</span> },
            { key: "expenses", figure: "expenses" as const, label: "Project expenses", value: <Money short value={s?.cost.expenses ?? 0} /> },
        ]
        : costPartsOf(domain).map((part) => ({ key: part.key, figure: SITE_FIGURES[part.key], label: part.label, value: <Money short value={s?.cost[part.key] ?? 0} /> }));

    async function exportCsv() {
        const slug = period.label.toLowerCase().replace(/[^a-z0-9]+/g, "-");
        try {
            await downloadFile(`/finance/${domain}/projects/export`, `financials-${slug}.csv`, range);
        } catch (e) {
            toast({ text: "The financials weren't exported", sub: errorMessage(e), icon: "alert" });
        }
    }

    return (
        <div className="page">
            <PageHead title="Financials" sub={`Revenue, cost and profit across every project · ${period.label}`}
                actions={
                    <>
                        <Segmented value={periodKey} onChange={(key) => choose({ key, days })} aria-label="Period"
                            options={(Object.keys(periods) as PeriodKey[]).map((k) => ({ value: k, label: periods[k].option ?? periods[k].label }))} />
                        {periodKey === "custom" && <DaysInput days={days} onChange={(picked) => choose({ key: "custom", days: picked })} />}
                        <button className="btn" onClick={exportCsv}><Icon name="download" />Export</button>
                    </>
                } />

            {summary.isError && !summary.data ? <div className="panel"><div className="panel-body"><LoadError error={summary.error} retry={() => summary.refetch()} what="the financials" /></div></div> : (
                <>
                    <KpiStrip spot="financials_figures" loading={!s} items={[
                        {
                            key: "revenue", figure: "revenue", value: <Money short value={s?.revenue ?? 0} />, sub: <span>{s?.clientProjects ?? 0} client projects · payments in the period</span>,
                            label: <>Revenue received<HelpHint article="revenue" label="revenue received">The money clients paid in the period, counted on the day it arrived. A project's own revenue is what was agreed.</HelpHint></>,
                        },
                        ...costTiles,
                        { key: "profit", figure: "profit", label: "Net profit", value: <Money short value={s?.profit ?? 0} />, sub: <span>revenue less {costWords(domain).toLowerCase()}</span> },
                        {
                            key: "margin", figure: "margin", value: money.pct(s?.margin), sub: <span>all-time client profit <Money short value={s?.allTimeClientProfit ?? 0} /></span>,
                            label: <>Margin<HelpHint article="profit-margin" label="margin">Net profit as a share of the revenue received in the period.</HelpHint></>,
                        },
                    ]} />

                    <Tabs value={tab} onChange={setTab} items={[
                        { key: "overview", label: "Overview", icon: "overview" },
                        { key: "projects", label: "Projects", icon: "projects", count: projects.data?.projects.length ?? null },
                        { key: "clients", label: "Clients", icon: "briefcase", count: clients.data?.length ?? null },
                        { key: "billing", label: "Billing", icon: "file", count: invoiceCount ?? null },
                        { key: "costs", label: "Costs", icon: "trendDown" },
                        { key: "insights", label: "Insights", icon: "target" },
                    ]} />

                    {tab === "overview" && (s ? <OverviewTab summary={s} months={monthly.data} projects={projects.data} label={period.label} tiles={tiles}
                        failed={{ months: failureOf(monthly), projects: failureOf(projects) }} />
                        : <div className="panel"><div className="panel-body"><SkeletonLines lines={8} /></div></div>)}
                    {tab === "projects" && <ProjectsTab projects={projects.data} failed={failureOf(projects)} tiles={tiles} />}
                    {tab === "clients" && <ClientsTab clients={clients.data} projects={projects.data} failed={{ clients: failureOf(clients), projects: failureOf(projects) }} />}
                    {tab === "billing" && <BillingTab domain={domain} tiles={tiles} />}
                    {tab === "costs" && <CostsTab costs={costs.data} error={costs.isError && !costs.data ? costs.error : null} retry={() => costs.refetch()} tiles={tiles} />}
                    {/* the risks and spending trends load only once this tab is open */}
                    {tab === "insights" && <DomainInsightsTab domain={domain} tiles={tiles} />}
                </>
            )}
            <BillingModalHost />
        </div>
    );
}
