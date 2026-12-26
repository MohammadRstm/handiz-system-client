import { useSearchParams } from "react-router";
import { downloadFile } from "@/api/download";
import { errorMessage } from "@/api/errors";
import { P } from "@/app/permissions/codes";
import { usePermissions } from "@/app/permissions/usePermissions";
import { KpiStrip } from "@/shared/components/Data/Kpi";
import { PageHead } from "@/shared/components/Data/Panel";
import Tabs from "@/shared/components/Data/Tabs";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { toast } from "@/shared/components/Feedback/toast";
import { ChipGroup, Segmented } from "@/shared/components/Forms/Filters";
import DaysInput from "@/shared/components/Forms/DaysInput";
import Select from "@/shared/components/Forms/Select";
import { addDays, companyToday, fmtDate, fmtDur, fmtH, fmtMonthY, fmtNumber, isMonthKey } from "@/shared/format/time";
import { daysLabel, monthEnd, quarterEnd, quarterLabel, quarterOf, quarterStart, type PeriodKind } from "@/shared/format/periods";
import { DAYS, linkedDays, useLinkedChoice, type Days } from "@/shared/hooks/useLinkedChoice";
import Icon from "@/shared/icons/Icon";
import { useOnScreen } from "@/shared/utils/protonScreen";
import { projectLabel } from "../../shared/projects/projectCodes";
import { useProjects } from "../../shared/projects/projectsApi";
import { usePeopleWork } from "../people/peopleWorkApi";
import { EntriesTab, MoneyTab, OverviewTab, PeopleTab, ProjectsTab, type ReportPerson, type Tile } from "./ReportTabs";
import { useWorkReport, type ReportScope } from "./reportsApi";
import UtilizationTab from "./UtilizationTab";
import { loadFailed } from "@/api/queryState";

type Tab = "overview" | "projects" | "people" | "utilization" | "money" | "entries";
const TABS: Tab[] = ["overview", "projects", "people", "utilization", "money", "entries"];

/** The most days a report covers (WorkReportQueryValidator). */
const MAX_DAYS = 3 * 366;

/** The period picked: a quarter or a year keeps which one, and a custom one its days. */
type Choice = { period: PeriodKind; quarter: string; year: string; days: Days };

/** Some days as the page's own period: a quarter or a year with a button, this month, the last 30 days, else the days themselves. */
function choiceOf(days: Days, today: string): Choice {
    const now = quarterOf(today);
    const same = (period: PeriodKind, year = now.year, quarter = now.quarter) => {
        const range = rangeOf({ period, year: String(year), quarter: String(quarter), days }, today);
        return range.from === days.from && range.to === days.to ? { period, year: String(year), quarter: String(quarter), days } : null;
    };
    const years = [now.year, now.year - 1];
    return same("month") ?? same("30d")
        ?? years.flatMap((year) => [1, 2, 3, 4].map((quarter) => same("quarter", year, quarter))).find((choice) => choice != null)
        ?? years.map((year) => same("year", year)).find((choice) => choice != null)
        ?? { period: "custom", year: String(now.year), quarter: String(now.quarter), days };
}

/** An id a link names (?project=12), as the filters keep it. */
const linkedId = (params: URLSearchParams, name: string) => (/^[1-9]\d*$/.test(params.get(name) ?? "") ? params.get(name) : null);

/** The days a report covers, as the prototype's Reports page picks them. */
function rangeOf(choice: Choice, today: string): { from: string; to: string; label: string } {
    const { period } = choice, year = +choice.year, quarter = +choice.quarter;
    if (period === "custom") return { ...choice.days, label: daysLabel(choice.days.from, choice.days.to, today) };
    if (period === "month") return { from: `${today.slice(0, 7)}-01`, to: today, label: fmtMonthY(today) };
    if (period === "30d") return { from: addDays(today, -29), to: today, label: "Last 30 days" };
    const from = period === "year" ? `${year}-01-01` : quarterStart(year, quarter);
    const end = period === "year" ? `${year}-12-31` : quarterEnd(year, quarter);
    // a period still running stops today; one that hasn't started covers its first day
    const to = end > today ? (from > today ? from : today) : end;
    return { from, to, label: period === "year" ? String(year) : quarterLabel(year, quarter) };
}

/** Company-wide analysis of logged work, and its money (the prototype's P.AdminReports). */
export default function ReportsPage() {
    const permissions = usePermissions();
    const today = companyToday();
    const now = quarterOf(today);
    // the tab is in the link (?tab=utilization), so Proton, Help and a shared link can open it
    const [params, setParams] = useSearchParams();
    const requested = params.get("tab") as Tab | null;
    const tab: Tab = requested && TABS.includes(requested) ? requested : "overview";
    const setTab = (t: Tab) => { params.set("tab", t); setParams(params, { replace: true }); };
    const thisMonth = today.slice(0, 7);
    // the filters are the page's own until the link names some (?from=&to=, ?project=, ?person=, ?month=)
    const [month, setMonth] = useLinkedChoice<string>(["month"], (link) => {
        const asked = link.get("month");
        return isMonthKey(asked) && asked <= thisMonth ? asked : null;
    }, thisMonth);
    const [choice, choose] = useLinkedChoice<Choice>(DAYS, (link) => {
        const linked = linkedDays(link, { maxDays: MAX_DAYS });
        return linked && choiceOf(linked, today);
    }, { period: "quarter", quarter: String(now.quarter), year: String(now.year), days: { from: addDays(today, -29), to: today } });
    const { period, quarter, year } = choice;
    const [projectId, setProjectId] = useLinkedChoice<string>(["project"], (link) => linkedId(link, "project"), "all");
    const seesWork = permissions.has(P.WORK_ENTRY_VIEW_ALL);
    const seesMoney = permissions.has(P.FINANCIAL_VIEW);
    const seesUtilization = permissions.has(P.REPORT_VIEW);
    // one person's work is for those who see everyone's, who have its picker
    const [personId, setPersonId] = useLinkedChoice<string>(["person"], (link) => (seesWork ? linkedId(link, "person") : null), "all");

    const range = rangeOf(choice, today);
    const scope: ReportScope = {
        from: range.from, to: range.to,
        projectId: projectId === "all" ? undefined : +projectId,
        userId: personId === "all" ? undefined : +personId,
    };
    const shownTab: Tab = (tab === "money" && !seesMoney) || (tab === "entries" && !seesWork) || (tab === "utilization" && !seesUtilization) ? "overview" : tab;
    const utilization = shownTab === "utilization";
    useOnScreen({ tab: shownTab, ...(utilization ? { from: `${month}-01`, to: month === thisMonth ? today : monthEnd(month) } : { from: range.from, to: range.to }) });
    // the utilization is a month of its own: the work report's period doesn't apply to it
    const query = useWorkReport(scope, !utilization);
    const projects = useProjects({ domain: "design", pageSize: 100 }, permissions.has(P.PROJECT_VIEW)).data?.items ?? [];
    const peopleWork = usePeopleWork(seesWork).data ?? [];
    const tiles = new Map<number, Tile>(projects.map((p) => [p.id, { icon: p.icon, tint: p.tint, photo: p.photoFileId }]));
    const people = new Map<number, ReportPerson>(peopleWork.map((r) => [r.id, { id: r.id, name: r.name, photoFileId: r.photoFileId, team: r.teamName }]));
    const r = query.data;

    const project = projects.find((p) => String(p.id) === projectId);
    const person = peopleWork.find((p) => String(p.id) === personId);
    const sub = utilization ? `Utilization · ${fmtMonthY(`${month}-01`)}` : ["Company-wide analysis", range.label, project?.title, person?.name].filter(Boolean).join(" · ");

    const tabs = (
        <Tabs value={shownTab} onChange={setTab} items={[
            { key: "overview" as const, label: "Overview", icon: "overview" as const },
            { key: "projects" as const, label: "By project", icon: "projects" as const, count: r?.byProject.length ?? null },
            { key: "people" as const, label: "By employee", icon: "people" as const, count: r?.byPerson.length ?? null },
            ...(seesUtilization ? [{ key: "utilization" as const, label: "Utilization", icon: "timer" as const }] : []),
            ...(seesMoney ? [{ key: "money" as const, label: "Money", icon: "card" as const }] : []),
            ...(seesWork ? [{ key: "entries" as const, label: "Work entries", icon: "list" as const, count: r?.entryCount ?? null }] : []),
        ]} />
    );

    async function exportCsv() {
        try {
            await downloadFile("/work-entries/export", `report-${range.from}-to-${range.to}.csv`, { ...scope });
        } catch (e) {
            toast({ text: "The report wasn't exported", sub: errorMessage(e), icon: "alert" });
        }
    }

    return (
        <div className="page">
            <PageHead title="Reports" sub={sub}
                actions={seesWork && !utilization && <button className="btn" onClick={exportCsv}><Icon name="download" />Export</button>} />

            {utilization ? <UtilizationTab month={month} thisMonth={thisMonth} onMonth={setMonth} tabs={tabs} people={people} /> : (
                <>
                    <div className="filters">
                        <Segmented value={period} onChange={(next) => choose({ ...choice, period: next })} aria-label="Period" options={[
                            { value: "quarter", label: "Quarter" }, { value: "month", label: "This month" }, { value: "30d", label: "Last 30 days" }, { value: "year", label: "Year" },
                            { value: "custom", label: "Custom" },
                        ]} />
                        {period === "custom" && <DaysInput days={choice.days} onChange={(days) => choose({ ...choice, days })} />}
                        {period === "quarter" && (
                            <ChipGroup value={quarter} onChange={(next) => choose({ ...choice, quarter: next })} aria-label="Quarter" options={["1", "2", "3", "4"].map((q) => ({ value: q, label: `Q${q}` }))} />
                        )}
                        {(period === "quarter" || period === "year") && (
                            <Select className="select sm" style={{ width: 92 }} aria-label="Year" value={year} onChange={(next) => choose({ ...choice, year: next })}
                                options={[now.year, now.year - 1].map((y) => ({ value: String(y), label: String(y) }))} />
                        )}
                        <div className="grow" />
                        <Select className="select sm" style={{ width: 190 }} aria-label="Project" value={projectId} onChange={setProjectId}
                            options={[{ value: "all", label: "All projects" }, ...projects.map((p) => ({ value: String(p.id), label: projectLabel(p) }))]} />
                        {seesWork && (
                            <Select className="select sm" style={{ width: 175 }} aria-label="Employee" value={personId} onChange={setPersonId}
                                options={[{ value: "all", label: "All employees" }, ...peopleWork.map((p) => ({ value: String(p.id), label: p.name }))]} />
                        )}
                    </div>

                    {loadFailed(query) ? <div className="panel"><div className="panel-body"><LoadError error={query.error} retry={() => query.refetch()} what="the report" /></div></div> : (
                        <>
                            <KpiStrip spot="reports_figures" loading={!r} items={[
                                { key: "hours", figure: "hours", label: "Hours logged", value: fmtNumber(Math.round((r?.totalMinutes ?? 0) / 60)), unit: "h" },
                                { key: "entries", figure: "entries", label: "Work entries", value: fmtNumber(r?.entryCount ?? 0) },
                                { key: "projects", figure: "projects", label: "Projects with activity", value: r?.projectCount ?? 0 },
                                { key: "people", figure: "people", label: "People logging", value: r?.peopleCount ?? 0 },
                                { key: "avg", label: "Average entry", value: r?.entryCount ? fmtDur(r.averageEntryMinutes) : "-" },
                                {
                                    key: "busiest", label: "Busiest week", value: r?.busiestWeek?.minutes ? fmtH(r.busiestWeek.minutes) : "-",
                                    sub: <span>{r?.busiestWeek?.minutes ? `week of ${fmtDate(r.busiestWeek.weekStart)}` : "no work in range"}</span>,
                                },
                            ]} />

                            {tabs}

                            {shownTab === "entries" ? <EntriesTab scope={scope} label={range.label} people={people} />
                                : !r ? <div className="panel"><div className="panel-body"><SkeletonLines lines={8} /></div></div>
                                    : shownTab === "projects" ? <ProjectsTab report={r} label={range.label} tiles={tiles} people={people} />
                                        : shownTab === "people" ? <PeopleTab report={r} label={range.label} tiles={tiles} people={people} />
                                            : shownTab === "money" ? <MoneyTab report={r} label={range.label} tiles={tiles} people={people} />
                                                : <OverviewTab report={r} label={range.label} tiles={tiles} people={people} />}
                        </>
                    )}
                </>
            )}
        </div>
    );
}
