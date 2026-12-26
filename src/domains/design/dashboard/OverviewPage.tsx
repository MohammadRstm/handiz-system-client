import { useState, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { P } from "@/app/permissions/codes";
import { usePermissions } from "@/app/permissions/usePermissions";
import type { Domain } from "@/app/permissions/permissions";
import { useDomain } from "@/app/routing/domainContext";
import { useCurrentUser } from "@/app/session/useSession";
import { useCompanySettings } from "@/app/shell/shellQueries";
import Board, { BoardButton } from "@/shared/components/Board/Board";
import { Delta } from "@/shared/components/Charts/Bars";
import { KpiTabs, type KpiTab } from "@/shared/components/Data/Kpi";
import Tabs from "@/shared/components/Data/Tabs";
import LoadError from "@/shared/components/Feedback/LoadError";
import DaysInput from "@/shared/components/Forms/DaysInput";
import { Segmented } from "@/shared/components/Forms/Filters";
import { PersonAvatar } from "@/shared/components/Identity/People";
import { Money } from "@/shared/components/Data/Money";
import { DOMAIN_LABEL } from "@/shared/format/labels";
import { money } from "@/shared/format/money";
import { customRange, kindOf, periodRange, quarterLabel, quarterOf, type PeriodKind } from "@/shared/format/periods";
import { addDays, companyToday, DAYS_LONG, fmtDayDateY, fmtH, fmtNumber, isoWeek, partsOf } from "@/shared/format/time";
import { DAYS, linkedDays, useLinkedChoice, type Days } from "@/shared/hooks/useLinkedChoice";
import Icon from "@/shared/icons/Icon";
import { useOnScreen } from "@/shared/utils/protonScreen";
import { useClientOverview } from "../../shared/clients/clientsApi";
import { MeetingsBoard } from "../../shared/meetings/Meetings";
import { costPartsOf, costWords } from "../../shared/finance/costParts";
import { useFinanceOverview } from "../../shared/finance/financeApi";
import { useProjects } from "../../shared/projects/projectsApi";
import { activityLevelOf } from "@/shared/components/Data/activity";
import { usePeopleWork } from "../people/peopleWorkApi";
import { followups } from "./followups";
import { FollowupsCard, HoursCard, InvoicedCard, OwedCard, ProfitCard, RevenueCostCard, StatusCard, TimeCard, TopClientsCard, type ProjectInfo } from "./OverviewCards";
import { useDashboard, useOverview, useUpcomingDeadlines } from "./overviewApi";
import { clickable } from "@/shared/utils/clickable";
import { loadFailed } from "@/api/queryState";
import HelpHint from "@/domains/shared/help/HelpHint";

type Period = Extract<PeriodKind, "quarter" | "month" | "30d" | "custom">;
/** The periods with a button of their own; any other days are a custom one. */
const PRESETS = ["month", "quarter", "30d"] as const;
/** The most days the API adds up at once (OverviewQueryValidator). */
const MAX_DAYS = 3 * 366;

/** A card that couldn't load, keeping its place on the board. */
function Failed({ query, what }: { query: { error: unknown; refetch: () => unknown }; what: string }) {
    return <div className="panel"><div className="panel-body"><LoadError error={query.error} retry={() => query.refetch()} what={what} /></div></div>;
}
const orFailed = (query: { isError: boolean; data: unknown; error: unknown; refetch: () => unknown }, what: string, node: ReactNode) =>
    loadFailed(query) ? <Failed query={query} what={what} /> : node;

type Tab = "overview" | "meetings";

/**
 * The overview an admin lands on: Design's, or Execution's dashboard. Admins set meetings from its Meetings tab;
 * super admins have theirs on the company overview, so they see them in one place.
 */
export default function OverviewRoute() {
    const domain = useDomain();
    const permissions = usePermissions();
    const [params, setParams] = useSearchParams();
    const meetings = permissions.isAdmin && !permissions.isSuperAdmin && permissions.has(P.MEETING_MANAGE);
    const tab: Tab = meetings && params.get("tab") === "meetings" ? "meetings" : "overview";
    const label = domain === "execution" ? "Dashboard" : "Overview";
    const open = (next: Tab) => {
        if (next === "overview") params.delete("tab");
        else params.set("tab", next);
        setParams(params, { replace: true });
    };
    const tabs = meetings && <Tabs value={tab} onChange={open} items={[{ key: "overview", label, icon: "overview" }, { key: "meetings", label: "Meetings", icon: "calendar" }]} />;

    if (tab === "overview") return <OverviewPage key={domain} domain={domain} tabs={tabs} />;
    return (
        <div className="page">
            <div className="page-head">
                <div>
                    <h1 className="page-title">{label}</h1>
                    <div className="page-sub">General meetings, and the meetings of {DOMAIN_LABEL[domain]}'s projects</div>
                </div>
            </div>
            {tabs}
            <MeetingsBoard domain={domain} newButton />
        </div>
    );
}

/**
 * This period's work and money on a board each person arranges (the prototype's P.AdminOverview). Execution
 * logs no hours, so its dashboard is the same board without the cards about work.
 */
function OverviewPage({ domain, tabs }: { domain: Domain; tabs: ReactNode }) {
    const navigate = useNavigate();
    const permissions = usePermissions();
    const me = useCurrentUser();
    const company = useCompanySettings().data;
    const [editing, setEditing] = useState(false);
    const design = domain === "design";
    const seesMoney = permissions.has(P.FINANCIAL_VIEW);
    const seesWork = design && permissions.has(P.WORK_ENTRY_VIEW_ALL);
    const seesClients = permissions.has(P.CLIENT_VIEW);
    const today = companyToday();
    // the days picked for a custom period: the last 30 days until someone changes them, or the link names some
    const [{ period, days }, choose] = useLinkedChoice<{ period: Period; days: Days }>(DAYS, (params) => {
        const linked = linkedDays(params, { maxDays: MAX_DAYS });
        return linked && { period: kindOf(PRESETS, linked, today) ?? "custom", days: linked };
    }, { period: "quarter", days: { from: addDays(today, -29), to: today } });
    const range = period === "custom" ? customRange(days.from, days.to) : periodRange(period, today);
    const months = period === "30d" ? 8 : 6;
    useOnScreen({ from: range.from, to: range.to });

    const overview = useOverview(period === "30d" ? "last30" : period, design, days);
    const dashboard = useDashboard(domain);
    const deadlines = useUpcomingDeadlines(domain, design);
    const clientOverview = useClientOverview(domain, seesClients);
    const peopleWork = usePeopleWork(seesWork);
    const projectList = useProjects({ domain, pageSize: 100 }, permissions.has(P.PROJECT_VIEW));
    const { summary, monthly, projects: finProjects, billing, attention: moneyAttention, clients: finClients } =
        useFinanceOverview(domain, { from: range.from, to: range.to, months }, seesMoney);

    const o = overview.data;
    const d = dashboard.data;
    const s = summary.data;
    const projects = new Map<number, ProjectInfo>((projectList.data?.items ?? []).map((p) => [p.id, {
        icon: p.icon, tint: p.tint, photo: p.photoFileId, activity: activityLevelOf(p.work?.activityLevel), targetDate: p.targetDate,
    }]));
    const online = (peopleWork.data ?? []).filter((r) => r.online && r.status === "active");
    const count = (status: string) => (o ?? d)?.projectsByStatus.find((x) => x.status === status)?.count ?? 0;
    const hour = partsOf(new Date()).hour;
    const greeting = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
    const q = quarterOf(today);
    const items = o ? followups(o.attention, seesMoney && design ? moneyAttention.data : [], today, (id) => projects.get(id)?.targetDate) : [];
    const weekStart = DAYS_LONG[company?.weekStart ?? 1];

    const activityFigures: KpiTab["items"] = [
        { key: "active", figure: "active_projects", label: "Active projects", value: count("active"), sub: <span>{count("hold")} on hold · {count("completed")} completed</span> },
        {
            key: "clients", figure: "clients", label: "Clients", value: d?.clients ?? 0,
            sub: clientOverview.data ? <span className="link" {...clickable(() => navigate(`/${domain}/clients`), "link")}>{clientOverview.data.withActiveWork} with active work</span> : undefined,
        },
        ...(!design ? [] : [{
            key: "hours", figure: "hours" as const, label: `Hours logged · ${range.label}`, value: fmtNumber(Math.round((o?.minutes ?? 0) / 60)), unit: "h",
            sub: o?.overtimeMinutes ? <span className="ot-text">{fmtH(o.overtimeMinutes)} overtime</span> : undefined,
            delta: o && <Delta value={o.minutes} prev={o.previousMinutes} label={`vs ${range.prevLabel}`} />,
        },
        { key: "entries", figure: "entries" as const, label: "Work entries", value: fmtNumber(o?.entries ?? 0), delta: o && <Delta value={o.entries} prev={o.previousEntries} label={`vs ${range.prevLabel}`} /> },
        { key: "logging", figure: "logging_this_week" as const, label: "Logging this week", value: `${o?.peopleLoggingThisWeek ?? 0} of ${o?.people ?? 0}`, sub: <span>{fmtH(o?.thisWeekMinutes ?? 0)} logged since {weekStart}</span> }]),
        ...(seesWork ? [{
            key: "online", label: "Online now", value: online.length,
            sub: <div className="av-stack">{online.slice(0, 6).map((r) => <PersonAvatar key={r.id} person={{ id: r.id, name: r.name, photoFileId: r.photoFileId }} size={18} />)}</div>,
        }] : []),
    ];

    const moneyFigures: KpiTab["items"] = [
        {
            key: "revenue", figure: "revenue", value: <Money short value={s?.revenue ?? 0} />, sub: <span>received from clients</span>,
            label: <>Revenue · {range.label}<HelpHint article="revenue" label="revenue">The money clients paid in this period, counted on the day it arrived.</HelpHint></>,
        },
        {
            key: "expected", figure: "expected_revenue", value: <Money short value={s?.expectedRevenue ?? 0} />,
            label: <>Expected revenue<HelpHint article="expected-revenue" label="expected revenue">What was agreed with clients in this period. Revenue is what they actually paid.</HelpHint></>,
            sub: <span>{domain === "execution" ? "work and supervision agreed, in this period" : "payments agreed on projects, in this period"}</span>,
        },
        {
            key: "cost", figure: "cost", label: "Total cost", value: <Money short value={s?.cost.total ?? 0} />,
            // "labour $12k · project expenses $1.6k"; a site's "site expenses $6k · ground labour $3k · other costs $0"
            sub: <span>{costPartsOf(domain).map((p) => `${p.key === "labour" ? "labour" : p.label.toLowerCase()} ${money.short(s?.cost[p.key] ?? 0)}`).join(" · ")}</span>,
        },
        { key: "profit", figure: "profit", label: "Net profit", value: <Money short value={s?.profit ?? 0} />, sub: <span>revenue less {costWords(domain).toLowerCase()}</span> },
        {
            key: "margin", figure: "margin", value: money.pct(s?.margin), sub: <span>in this period</span>,
            label: <>Margin<HelpHint article="profit-margin" label="margin">Net profit as a share of the revenue received in this period.</HelpHint></>,
        },
        {
            key: "outstanding", figure: "outstanding", value: <Money short value={s?.billing.outstanding ?? 0} />,
            label: <>Outstanding<HelpHint article="billing-terms" label="outstanding">What clients still have to pay on invoices already sent, as of today.</HelpHint></>,
            sub: <span className={s?.billing.overdue ? "down" : ""}>of <Money short value={s?.billing.invoiced ?? 0} /> invoiced{s?.billing.overdue ? ` · ${money.short(s.billing.overdue)} overdue` : ""}</span>,
        },
    ];

    // one card for the figures: the money first for those who see it, the activity a tab away
    const keyFigures = (
        <KpiTabs tabs={[
            ...(seesMoney ? [{ key: "financial", spot: "dashboard_figures" as const, label: "Financial", items: moneyFigures, loading: !s, instead: loadFailed(summary) ? <Failed query={summary} what="the money" /> : undefined }] : []),
            { key: "activity", spot: "dashboard_activity", label: "Activity", items: activityFigures, loading: (design && !o) || !d },
        ]} />
    );

    return (
        <div className="page">
            <div className="page-head">
                <div>
                    <h1 className="page-title">Good {greeting}, {me.firstName || me.email}</h1>
                    <div className="page-sub">{fmtDayDateY(today)} · {quarterLabel(q.year, q.quarter)} · week {isoWeek(today)}</div>
                </div>
                <div className="page-actions">
                    <Segmented value={period} onChange={(next) => choose({ period: next, days })} aria-label="Period" options={[
                        { value: "quarter", label: "This quarter" }, { value: "month", label: "This month" }, { value: "30d", label: "Last 30 days" },
                        { value: "custom", label: "Custom" },
                    ]} />
                    {period === "custom" && <DaysInput days={days} onChange={(picked) => choose({ period: "custom", days: picked })} />}
                    <button className="btn" onClick={() => navigate(`/${domain}/overview/workload`)}><Icon name="people" />Workload</button>
                    {permissions.has(P.REQUIREMENT_MANAGE) && (
                        <button className="btn" onClick={() => navigate(`/${domain}/overview/handed-out`)}><Icon name="send" />Handed out</button>
                    )}
                    <BoardButton editing={editing} onToggle={() => setEditing((e) => !e)} />
                    {permissions.has(P.PROJECT_CREATE) && (
                        <button className="btn btn-primary" onClick={() => navigate(`/${domain}/projects?new=1`)}><Icon name="plus" />New project</button>
                    )}
                </div>
            </div>

            {tabs}
            {loadFailed(overview) && <div style={{ marginBottom: 14 }}><Failed query={overview} what="the overview" /></div>}
            {/* Execution's board, and Design's project counts, come from the dashboard */}
            {loadFailed(dashboard) && <div style={{ marginBottom: 14 }}><Failed query={dashboard} what="the dashboard" /></div>}

            <Board id={`overview-${domain}`} editing={editing} onDone={() => setEditing(false)} cards={[
                { key: "figures", label: "Key figures", span: 12, node: keyFigures },
                design && { key: "hours", spot: "dashboard_hours", label: "Hours logged per week", span: 7, node: <HoursCard overview={o} label={range.label} prevLabel={range.prevLabel} /> },
                design && { key: "followups", spot: "dashboard_needs_attention", label: "Needs attention & deadlines", span: 5, node: <FollowupsCard items={items} deadlines={deadlines.data} loading={!o}
                    deadlinesFailed={loadFailed(deadlines) ? { error: deadlines.error, retry: () => void deadlines.refetch() } : null} /> },
                design && { key: "time", spot: "dashboard_time_by_project", label: "Where the time went", span: 7, node: <TimeCard overview={o} label={range.label} projects={projects} /> },
                { key: "status", spot: "dashboard_projects_by_status", label: "Projects by status", span: design ? 5 : 12, node: <StatusCard overview={o} dashboard={d} execution={!design} /> },
                seesMoney && { key: "revcost", spot: "dashboard_revenue_cost", label: "Revenue against cost", span: 7, node: <RevenueCostCard months={monthly.data} error={loadFailed(monthly) ? monthly.error : null} retry={() => monthly.refetch()} /> },
                seesMoney && { key: "profit", spot: "dashboard_profit_by_project", label: "Profit by project", span: 5, node: orFailed(finProjects, "the projects' profit", <ProfitCard finance={finProjects.data} projects={projects} />) },
                seesMoney && { key: "invoiced", spot: "dashboard_invoiced_collected", label: "Invoiced against collected", span: 7, node: orFailed(billing, "the billing", <InvoicedCard billing={billing.data} />) },
                seesMoney && { key: "owed", spot: "dashboard_money_owed", label: "Money owed to us", span: 5, node: orFailed(billing, "what is owed", <OwedCard billing={billing.data} />) },
                seesMoney && { key: "clients", spot: "dashboard_top_clients", label: "Top clients", span: 12, node: orFailed(finClients, "the clients", <TopClientsCard clients={finClients.data} />) },
            ]} />
        </div>
    );
}
