import { useState } from "react";
import { loadFailed } from "@/api/queryState";
import { BasisNote } from "@/domains/shared/finance/insights/InsightParts";
import { Kpi } from "@/shared/components/Data/Kpi";
import { Money } from "@/shared/components/Data/Money";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { Segmented } from "@/shared/components/Forms/Filters";
import { money } from "@/shared/format/money";
import { fmtMonthY } from "@/shared/format/time";
import { CASES, FORECAST_MONTHS, useCashForecast, type CashForecast, type ForecastCase, type ForecastFigures, type ForecastMonths } from "./forecastApi";

const CASE_KEYS = Object.keys(CASES) as ForecastCase[];

/** One month's row for the case shown: every figure is the API's. */
function MonthRow({ label, figures, due }: { label: string; figures: ForecastFigures; due: number | null }) {
    return (
        <tr>
            <td>{label}</td>
            <td className="r mono"><Money value={figures.in} /></td>
            <td className="r mono"><Money value={-figures.out} /></td>
            <td className="r mono"><Money value={figures.net} tone="auto" /></td>
            <td className="r mono"><Money value={figures.cumulative} tone="auto" /></td>
            <td className="r mono">{due == null ? <span className="muted">-</span> : <Money value={due} />}</td>
        </tr>
    );
}

/** The months ahead in the case shown, with this month first. */
function Months({ f, shown }: { f: CashForecast; shown: ForecastCase }) {
    return (
        <div className="tbl-wrap">
            <table className="tbl tbl-min-sm" aria-label="The months ahead">
                <thead>
                    <tr>
                        <th>Month</th><th className="r">Money in</th><th className="r">Money out</th><th className="r">Left</th>
                        <th className="r">Running total from today</th><th className="r">Invoices falling due</th>
                    </tr>
                </thead>
                <tbody>
                    <MonthRow label={`${fmtMonthY(f.thisMonth.month)} (this month)`} figures={f.thisMonth[shown]} due={null} />
                    {f.ahead.map((m) => <MonthRow key={m.month} label={fmtMonthY(m.month)} figures={m[shown]} due={m.invoicedDue} />)}
                </tbody>
            </table>
        </div>
    );
}

/** What goes out each month ahead, the same in every case. */
function MonthlyOut({ f }: { f: CashForecast }) {
    const p = f.pace;
    return (
        <div className="co-sheet">
            <div className="co-line"><span>Money in at the recent pace</span><b className="mono"><Money value={p.received} /></b></div>
            {p.payroll != null && <div className="co-line"><span>Salaries</span><b className="mono"><Money value={-p.payroll} /></b></div>}
            <div className="co-line"><span>Project costs</span><b className="mono"><Money value={-p.projectCosts} /></b></div>
            <div className="co-line"><span>Recurring company expenses</span><b className="mono"><Money value={-p.overhead} /></b></div>
            <div className="co-line"><span>Advertising</span><b className="mono"><Money value={-p.advertising} /></b></div>
        </div>
    );
}

/** What clients owe today on open invoices, and what each case takes as lost. */
function Owed({ f }: { f: CashForecast }) {
    const o = f.owed;
    return (
        <div className="co-sheet">
            <div className="co-line"><span>Overdue</span><b className="mono"><Money value={o.overdue} /></b></div>
            <div className="co-line sub"><span>Of which over {o.longDays} days</span><b className="mono"><Money value={o.overdueLong} /></b></div>
            <div className="co-line"><span>Falling due within the forecast</span><b className="mono"><Money value={o.dueAhead} /></b></div>
            <div className="co-line"><span>Due later, or with no due day</span><b className="mono"><Money value={o.dueLater} /></b></div>
            <div className="co-line rule"><span>Taken as lost in the cautious case</span><b className="mono"><Money value={o.atRiskCautious} /></b></div>
            <div className="co-line"><span>Taken as lost in the worse case</span><b className="mono"><Money value={o.atRiskWorse} /></b></div>
        </div>
    );
}

/**
 * The company's cash this month and the months ahead, in the API's three cases, and what clients owe. The figures are
 * the API's forecast from the recent pace; which case to expect is a question for Proton, which reads the country's news.
 */
export default function CompanyForecast() {
    const [months, setMonths] = useState<ForecastMonths>(3);
    const [shown, setShown] = useState<ForecastCase>("expected");
    const forecast = useCashForecast(months);
    const f = forecast.data;

    if (loadFailed(forecast)) {
        return <div className="panel"><div className="panel-body"><LoadError error={forecast.error} retry={() => forecast.refetch()} what="the forecast" /></div></div>;
    }

    const last = f?.ahead[f.ahead.length - 1];
    return (
        <div className="grid">
            <div className="panel">
                <div className="panel-head">
                    <div>
                        <div className="panel-title">The months ahead</div>
                        <div className="panel-sub">A forecast from the recent pace, not a promise. Nothing here is saved.</div>
                    </div>
                    <div className="panel-tools row" style={{ gap: 8 }}>
                        <Segmented aria-label="Case shown" value={shown} onChange={setShown} options={CASE_KEYS.map((c) => ({ value: c, label: CASES[c] }))} />
                        <Segmented aria-label="Months shown" value={String(months)} onChange={(v) => setMonths(Number(v) as ForecastMonths)}
                            options={FORECAST_MONTHS.map((n) => ({ value: String(n), label: n === 1 ? "1 month" : `${n} months` }))} />
                    </div>
                </div>
                <div className="panel-body">
                    {!f ? <SkeletonLines lines={6} /> : (
                        <>
                            <div className="kpis">
                                <Kpi label="This month lands at" value={<Money short value={f.thisMonth[shown].net} tone="auto" />} sub={`${CASES[shown].toLowerCase()} case`} />
                                {last && <Kpi label={`Running total by ${fmtMonthY(last.month)}`} value={<Money short value={last[shown].cumulative} tone="auto" />} sub="from today" />}
                                <Kpi label="Overdue today" value={<Money short value={f.owed.overdue} />} sub={`over ${f.owed.longDays} days: ${money.fmt(f.owed.overdueLong)}`} />
                            </div>
                            {!f.salariesIncluded && (
                                <p className="hint mt-s" role="note">Money out is before salaries: only people who can see Salaries get the company's salary total in the forecast.</p>
                            )}
                            <div className="mt"><Months f={f} shown={shown} /></div>
                            <p className="hint mt-s">
                                {f.cases.find((c) => c.case === shown)?.means} Which case to expect depends on {f.country}'s economy, news and security:
                                ask Proton, which looks them up and says which case they support.
                            </p>
                        </>
                    )}
                </div>
            </div>
            {f && (
                <div className="grid g-2">
                    <div className="panel">
                        <div className="panel-head"><div><div className="panel-title">Each month ahead</div><div className="panel-sub">The same in every case: costs go on whatever comes in</div></div></div>
                        <div className="panel-body"><MonthlyOut f={f} /></div>
                    </div>
                    <div className="panel">
                        <div className="panel-head"><div><div className="panel-title">What clients owe</div><div className="panel-sub">Open invoices today, as billed</div></div></div>
                        <div className="panel-body"><Owed f={f} /></div>
                    </div>
                </div>
            )}
            {f && <BasisNote basis={f.basis} label="How the forecast is worked out" />}
        </div>
    );
}
