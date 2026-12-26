import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { errorMessage } from "@/api/errors";
import { P } from "@/app/permissions/codes";
import { usePermissions } from "@/app/permissions/usePermissions";
import { CompositionBar } from "@/shared/components/Charts/Bars";
import Columns from "@/shared/components/Charts/Columns";
import Figure from "@/shared/components/Charts/Figure";
import LineChart from "@/shared/components/Charts/LineChart";
import { KpiStrip } from "@/shared/components/Data/Kpi";
import { MixedCurrency, Money } from "@/shared/components/Data/Money";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { toast } from "@/shared/components/Feedback/toast";
import MenuButton from "@/shared/components/Overlays/MenuButton";
import { money } from "@/shared/format/money";
import { addDays, companyToday, fmtDate, fmtDateY, fmtMonthY, MONTHS, partsOf } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import { useCancelOverhead, useCompanyMonths, useCompanyYear, useOneOffs, useOverhead, useOverheadMonths, type CompanyMonth, type OneOff, type OverheadLine } from "./companyApi";
import { YEARS_BACK } from "./companyPeriod";
import OneOffModal from "./OneOffModal";
import OneOffPanel from "./OneOffPanel";
import OverheadModal from "./OverheadModal";
import OverheadGroupsModal from "./OverheadGroupsModal";
import { loadFailed } from "@/api/queryState";
import { spotProps, rowProps } from "@/shared/utils/protonSpot";

const monthLabel = (m: string) => MONTHS[+m.slice(5, 7) - 1];
/** The composition bar's colours, one per category shown. */
const PALETTE = ["var(--heat-3)", "var(--cost)", "var(--now)", "var(--ok)", "var(--warn-mark)", "var(--heat-1)"];
const usd = (totals: { currency: string; total: number }[]) => totals.find((t) => t.currency === "USD")?.total ?? 0;
const others = (totals: { currency: string; total: number }[]) => totals.filter((t) => t.currency !== "USD").map((t) => ({ currency: t.currency, amount: t.total }));

/**
 * Subscriptions and running costs (the prototype's P.CompanyOverhead): they belong to the company, never to
 * a business or a project, so only the company area shows them. Kept per currency, never converted.
 */
export default function CompanyExpensesPage() {
    const navigate = useNavigate();
    const permissions = usePermissions();
    const canEdit = permissions.has(P.OVERHEAD_MANAGE);
    const canSort = permissions.has(P.OVERHEAD_CATEGORY_MANAGE);
    const overhead = useOverhead();
    // the company's profit and total cost need company:view; overhead:manage alone sees the expenses themselves
    const seesCompany = permissions.has(P.COMPANY_VIEW);
    const months = useCompanyMonths(13, seesCompany);
    // the profit chart shows one year at a time, this one first
    const thisYear = partsOf(companyToday()).year;
    const [chartYear, setChartYear] = useState(thisYear);
    const yearMonths = useCompanyYear(chartYear, seesCompany);
    const yearList = yearMonths.data ?? [];
    const overheadMonths = useOverheadMonths(13, !seesCompany);
    const monthsQuery = seesCompany ? months : overheadMonths;
    const cancel = useCancelOverhead();
    const [editing, setEditing] = useState<OverheadLine | true | null>(null);
    const [editingOneOff, setEditingOneOff] = useState<OneOff | true | null>(null);
    // this month's one-offs, for the tile
    const thisOneOffs = useOneOffs(companyToday().slice(0, 7));
    // ?add=1 (from search) opens the new recurring expense form, ?add=one-off the one-off form
    const [params, setParams] = useSearchParams();
    const asked = params.get("add") === "1" && canEdit;
    const askedOneOff = params.get("add") === "one-off" && canEdit;
    const closeEditing = () => {
        setEditing(null);
        if (asked || params.has("edit")) { params.delete("add"); params.delete("edit"); setParams(params, { replace: true }); }
    };
    // ?oneoff={id} (from Proton) opens that one-off expense, in whichever month it was spent
    const linkedOneOff = canEdit || seesCompany ? Number(params.get("oneoff")) || null : null;
    const closeLinkedOneOff = () => { params.delete("oneoff"); setParams(params, { replace: true }); };
    const closeOneOff = () => {
        setEditingOneOff(null);
        if (askedOneOff) { params.delete("add"); setParams(params, { replace: true }); }
    };
    const o = overhead.data;
    // ?edit={id} opens that expense's window (Proton fills it there)
    const linkedLine = canEdit && !editing ? o?.lines.find((l) => String(l.id) === params.get("edit")) ?? null : null;
    const list = months.data ?? [];
    // company expenses per month, from whichever the person may see
    const perMonthRows = seesCompany ? months.data?.map((m) => ({ month: m.month, overhead: m.overhead }))
        : overheadMonths.data?.map((m) => ({ month: m.month, overhead: usd(m.totals) }));
    const active = (o?.lines ?? []).filter((l) => !l.isCancelled);
    // a cancelled line can be taken back until the end of the month it stops after, unless another line with
    // its name carries on from the next day (a change of currency, or it was added again): both would charge
    const carriedOn = (l: OverheadLine) => (o?.lines ?? []).some((x) => x.id !== l.id && x.name.toLowerCase() === l.name.toLowerCase() && x.group.id === l.group.id
        && l.endedOn != null && x.startedOn === addDays(l.endedOn, 1));
    const canResume = (l: OverheadLine) => l.isCancelled && l.endedOn != null && l.endedOn >= companyToday() && !carriedOn(l);
    const perMonth = usd(o?.monthTotals ?? []);
    // this month's categories in USD, largest first: the two biggest have a tile, the bar shows five and the rest together
    const groups = (o?.groupTotals ?? []).filter((t) => t.currency === "USD" && t.total > 0).sort((a, b) => b.total - a.total)
        .map((t) => ({ id: t.groupId, name: t.name, total: t.total }));
    const shownGroups = groups.length > 6 ? [...groups.slice(0, 5), { id: 0, name: "Everything else", total: groups.slice(5).reduce((s, g) => s + g.total, 0) }] : groups;
    const [managing, setManaging] = useState(false);
    const year = (perMonthRows ?? []).reduce((t, m) => t + m.overhead, 0);
    const current = list[list.length - 1];
    const currentCost = current ? current.labour + current.expenses + current.materials + current.groundLabour + current.overhead : 0;

    /** "Add expense" asks which kind: one that repeats every month, or a cost paid once. */
    const addMenu = (buttonClass: string) => (
        <MenuButton icon="plus" text="Add expense" label="Add expense" buttonClass={buttonClass} align="right" width={230}>
            {(close) => (
                <div>
                    <button className="pop-item" onClick={() => { close(); setEditing(true); }}><Icon name="refresh" />Recurring monthly expense</button>
                    <button className="pop-item" onClick={() => { close(); setEditingOneOff(true); }}><Icon name="calendar" />One-off expense</button>
                </div>
            )}
        </MenuButton>
    );

    function toggle(line: OverheadLine) {
        const resume = line.isCancelled;
        cancel.mutate({ id: line.id, resume }, {
            onSuccess: (removed) => toast(removed
                ? { text: `${line.name} removed`, sub: "It hadn't started yet, so it was never charged.", icon: "trash" }
                : { text: `${line.name} ${resume ? "reactivated" : "cancelled"}`, sub: resume ? "Charged every month again." : "Charged until the end of this month. Past months are unchanged.", icon: "checkCircle" }),
            onError: (e) => toast({ text: `${line.name} wasn't ${resume ? "reactivated" : "cancelled"}`, sub: errorMessage(e), icon: "alert" }),
        });
    }

    return (
        <div className="page">
            <div className="page-head">
                <div>
                    <h1 className="page-title">Company expenses</h1>
                    <div className="page-sub">Recurring and one-off costs the company carries - never charged to a project, a client or a business.</div>
                </div>
                <div className="page-actions">
                    {permissions.has(P.COMPANY_VIEW) && <button className="btn" onClick={() => navigate("/company/overview")}><Icon name="chartTile" />Company overview</button>}
                    {canEdit && addMenu("btn btn-primary")}
                </div>
            </div>

            {loadFailed(overhead) ? <div className="panel"><div className="panel-body"><LoadError error={overhead.error} retry={() => overhead.refetch()} what="the company's expenses" /></div></div> : (
                <>
                    <KpiStrip spot="expenses_figures" loading={!o || (!perMonthRows && !loadFailed(monthsQuery)) || (!thisOneOffs.data && !loadFailed(thisOneOffs))} items={[
                        {
                            key: "month", label: "Company expenses per month", value: money.fmt(perMonth),
                            sub: <span>{active.length} recurring lines{others(o?.monthTotals ?? []).length > 0 && <> · <MixedCurrency amounts={others(o!.monthTotals)} /></>}</span>,
                        },
                        ...groups.slice(0, 2).map((g) => ({
                            key: `group-${g.id}`, label: g.name, value: money.fmt(g.total),
                            sub: <span>{Math.round((g.total / (perMonth || 1)) * 100)}% of company expenses</span>,
                        })),
                        {
                            key: "one-off", label: "One-off this month", value: money.fmt(usd(thisOneOffs.data?.totals ?? [])),
                            sub: <span>{thisOneOffs.data?.items.length ?? 0} paid once{others(thisOneOffs.data?.totals ?? []).length > 0 && <> · <MixedCurrency amounts={others(thisOneOffs.data!.totals)} /></>}</span>,
                        },
                        { key: "year", label: "Last 13 months", value: <Money short value={year} />, sub: <span>charged to the company</span> },
                        ...(seesCompany ? [{
                            key: "share", label: "Share of this month's cost", value: currentCost ? `${Math.round(((current?.overhead ?? 0) / currentCost) * 100)}%` : "-",
                            sub: <span>of <Money short value={currentCost} /> total cost</span>,
                        }] : []),
                    ]} />
                    {loadFailed(monthsQuery) && <div className="mt-s"><LoadError error={monthsQuery.error} retry={() => monthsQuery.refetch()} what="the months" /></div>}

                    <div className={seesCompany ? "grid g-8-4 mt" : "mt"} {...spotProps("expenses_charts")}>
                        {seesCompany && <Figure title={`What company expenses do to each month · ${chartYear}`}
                            sub="The company's net profit, after company expenses, one-off expenses, fixed salaries, paid leave, the overtime premium, advances written off, advertising and AI media, against what it would have been without them."
                            tools={
                                <div className="row" style={{ gap: 4 }}>
                                    <button className="icon-btn" aria-label="Previous year" disabled={chartYear <= thisYear - YEARS_BACK} onClick={() => setChartYear((y) => y - 1)}><Icon name="chevronLeft" /></button>
                                    <b className="mono" style={{ minWidth: 44, textAlign: "center" }}>{chartYear}</b>
                                    <button className="icon-btn" aria-label="Next year" disabled={chartYear >= thisYear} onClick={() => setChartYear((y) => y + 1)}><Icon name="chevronRight" /></button>
                                </div>
                            }
                            table={{
                                cols: [{ label: "Month" }, { label: "Company expenses", right: true }, { label: "One-off expenses", right: true }, { label: "Fixed salaries", right: true }, { label: "Paid leave", right: true }, { label: "Overtime premium", right: true }, { label: "Advances written off", right: true }, { label: "Advertising", right: true }, { label: "AI media", right: true }, { label: "Profit before", right: true }, { label: "Net profit", right: true }],
                                rows: yearList.map((m) => [fmtMonthY(m.month), money.fmt(m.overhead), money.fmt(oneOffOf(m)), money.fmt(salariesOf(m)), money.fmt(paidLeaveOf(m)), money.fmt(premiumOf(m)), money.fmt(writeOffOf(m)), money.fmt(advertisingOf(m)), money.fmt(aiMediaOf(m)), money.fmt(m.profitBeforeOverhead), money.fmt(netOf(m))]),
                            }}>
                            {loadFailed(yearMonths) ? <LoadError error={yearMonths.error} retry={() => yearMonths.refetch()} what={`${chartYear}'s months`} />
                                : !yearMonths.data ? <SkeletonLines lines={7} /> : (
                                <>
                                    <LineChart height={210} tickEvery={2} format={(v) => money.short(v)} series={[
                                        { label: "Profit before company expenses", ghost: true, dash: true, points: yearList.map((m) => ({ y: m.profitBeforeOverhead, label: monthLabel(m.month), tip: fmtMonthY(m.month) })) },
                                        { label: "Net profit", area: true, points: yearList.map((m) => ({ y: netOf(m), label: monthLabel(m.month), tip: fmtMonthY(m.month) })) },
                                    ]} />
                                    <div className="chart-note">
                                        The gap between the two lines is company expenses, one-off expenses, fixed salaries, paid leave, the overtime premium, advances written off, advertising and AI media
                                        - {money.fmt(yearList.reduce((t, m) => t + m.overhead + oneOffOf(m) + salariesOf(m) + paidLeaveOf(m) + premiumOf(m) + writeOffOf(m) + advertisingOf(m) + aiMediaOf(m), 0))} in {chartYear}{chartYear === thisYear ? " so far" : ""},
                                        carried by the company rather than by any one project.
                                    </div>
                                </>
                            )}
                        </Figure>}
                        <div className="stack">
                            <Figure title="Company expenses per month" sub="Recurring expenses only, as subscriptions start and stop. One-off expenses are listed below.">
                                {!perMonthRows ? <SkeletonLines lines={4} /> : year === 0 ? <p className="muted" style={{ padding: "8px 0" }}>No company expenses in the last 13 months.</p> : (
                                    <Columns height={150} labelEvery={3} format={(v) => money.short(v)} seriesLabel="Company expenses"
                                        data={perMonthRows.map((m) => ({ label: monthLabel(m.month), tip: fmtMonthY(m.month), value: m.overhead }))} />
                                )}
                            </Figure>
                            <Figure title="What it is made of" sub={perMonthRows?.length ? fmtMonthY(perMonthRows[perMonthRows.length - 1].month) : ""}>
                                <CompositionBar height={18} parts={shownGroups.map((g, i) => ({ label: g.name, value: g.total, color: PALETTE[i % PALETTE.length] }))} />
                                <div className="chart-note">Company expenses are company-wide - they are never charged to a project or a client.</div>
                            </Figure>
                        </div>
                    </div>

                    <div className="panel mt" {...spotProps("expenses_recurring")}>
                        <div className="panel-head">
                            <div>
                                <div className="panel-title">Recurring monthly expenses</div>
                                <div className="panel-sub">Subscriptions and running costs. They repeat every month and come out of the company's net profit.</div>
                            </div>
                            {(canEdit || canSort) && (
                                <div className="panel-tools">
                                    {canSort && <button className="btn btn-sm" onClick={() => setManaging(true)}><Icon name="list" />Categories</button>}
                                    {canEdit && addMenu("btn btn-sm btn-primary")}
                                </div>
                            )}
                        </div>
                        {!o ? <div className="panel-body"><SkeletonLines lines={5} /></div> : (
                            <div className="tbl-wrap">
                                <table className="tbl tbl-min-sm">
                                    <thead><tr><th>Name</th><th>Category</th><th className="r">Monthly</th><th className="r">Per year</th><th>Status</th><th>Since</th>{canEdit && <th />}</tr></thead>
                                    <tbody>
                                        {o.lines.slice().sort((a, b) => (b.currentAmount ?? 0) - (a.currentAmount ?? 0)).map((line) => (
                                            <tr key={line.id} {...rowProps("company_expense", line.id)}>
                                                <td><b>{line.name}</b></td>
                                                <td className="muted">{line.group.name}</td>
                                                <td className="r mono">{line.currentAmount != null ? money.fmt(line.currentAmount, line.currency) : <span className="muted">-</span>}</td>
                                                <td className="r mono muted">{line.perYear != null && !line.isCancelled ? <Money short value={line.perYear} currency={line.currency} /> : "-"}</td>
                                                <td>
                                                    {line.isCancelled
                                                        ? <span className="badge badge-archived">Cancelled{line.endedOn ? ` ${fmtDate(line.endedOn)}` : ""}</span>
                                                        : <span className="badge badge-active"><Icon name="circleDot" />Active</span>}
                                                </td>
                                                <td className="muted nowrap">{fmtDateY(line.startedOn)}</td>
                                                {canEdit && (
                                                    <td className="r">
                                                        <MenuButton icon="dots" label={`${line.name} actions`} width={190}>
                                                            {(close) => (
                                                                <div>
                                                                    <button className="pop-item" onClick={() => { close(); setEditing(line); }}><Icon name="edit" />Edit</button>
                                                                    {(!line.isCancelled || canResume(line)) && (
                                                                        <button className="pop-item" onClick={() => { close(); toggle(line); }}>
                                                                            <Icon name={line.isCancelled ? "play" : "pause"} />{line.isCancelled ? "Reactivate" : "Cancel subscription"}
                                                                        </button>
                                                                    )}
                                                                </div>
                                                            )}
                                                        </MenuButton>
                                                    </td>
                                                )}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                                {o.lines.length === 0 && <p className="muted" style={{ padding: 14 }}>No company expenses yet.</p>}
                            </div>
                        )}
                        <div className="panel-foot"><span className="muted">Cancelling a line stops it after this month - past months keep the cost they carried.</span></div>
                    </div>

                    <OneOffPanel onEdit={setEditingOneOff} linked={linkedOneOff} onLinked={closeLinkedOneOff} />
                </>
            )}
            {managing && <OverheadGroupsModal onClose={() => setManaging(false)} />}
            {(editing || asked || linkedLine) && <OverheadModal line={editing && editing !== true ? editing : linkedLine} onClose={closeEditing} />}
            {(editingOneOff || askedOneOff) && <OneOffModal item={editingOneOff && editingOneOff !== true ? editingOneOff : null} onClose={closeOneOff} />}
        </div>
    );
}

// An API from before these salaries were in each month sends none of these fields: the net profit is then the profit after overhead.
const oneOffOf = (m: CompanyMonth) => m.oneOffExpenses ?? 0;
const salariesOf = (m: CompanyMonth) => m.fixedSalaries ?? 0;
const paidLeaveOf = (m: CompanyMonth) => m.paidLeave ?? 0;
const premiumOf = (m: CompanyMonth) => m.overtimePremium ?? 0;
const writeOffOf = (m: CompanyMonth) => m.advanceWriteOffs ?? 0;
const advertisingOf = (m: CompanyMonth) => m.advertising ?? 0;
const aiMediaOf = (m: CompanyMonth) => m.aiMedia ?? 0;
const netOf = (m: CompanyMonth) => m.netProfit ?? m.profitAfterOverhead;
