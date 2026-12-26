import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { errorMessage } from "@/api/errors";
import { downloadFile, fetchBlob, printFile } from "@/api/download";
import { loadFailed } from "@/api/queryState";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { toast } from "@/shared/components/Feedback/toast";
import { Segmented } from "@/shared/components/Forms/Filters";
import { money } from "@/shared/format/money";
import { monthEnd } from "@/shared/format/periods";
import { companyToday, MONTHS_LONG, partsOf } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import { cx } from "@/shared/utils/cx";
import { useOnScreen } from "@/shared/utils/protonScreen";
import { useCompanyYear } from "../companyApi";

/** The first year a report can be made for (MonthlyReportService.MinYear). */
const FIRST_YEAR = 2000;
/** How many years the annual list shows, this one first. */
const YEARS_LISTED = 5;
const MONTHLY = "/company/reports/monthly";
const ANNUAL = "/company/reports/annual";

type Kind = "monthly" | "annual";

/** "2026-11" for a month key's report: the first day of the month, as the API asks for it. */
const firstDay = (month: string) => `${month}-01`;
const monthName = (month: string) => `${MONTHS_LONG[partsOf(firstDay(month)).month]} ${partsOf(firstDay(month)).year}`;

/** One report's PDF, as an address the page can show; let go when another is chosen. */
function useReportPdf(url: string, params: Record<string, string | number>) {
    const query = useQuery({
        queryKey: ["company", "reports", url, params],
        queryFn: async () => (await fetchBlob(url, params)).blob,
        staleTime: 5 * 60_000,
    });
    const address = useMemo(() => (query.data ? URL.createObjectURL(query.data) : null), [query.data]);
    useEffect(() => () => { if (address) URL.revokeObjectURL(address); }, [address]);
    return { ...query, address };
}

/**
 * The company's reports (company:view and financial:view, the super admins'): the monthly report of each month of a year,
 * or the annual report of each calendar year (this one "to date"), each with its revenue and net profit, and the chosen
 * one shown as the PDF it prints as, to print or download. Black and white, made for printing.
 */
export default function CompanyReportsPage() {
    const today = companyToday();
    const thisMonth = today.slice(0, 7);
    const thisYear = partsOf(today).year;
    const [params, setParams] = useSearchParams();
    const kind: Kind = params.get("kind") === "annual" ? "annual" : "monthly";
    const asked = Number(params.get("year"));
    const year = Number.isInteger(asked) && asked >= FIRST_YEAR && asked <= thisYear ? asked : thisYear;

    const go = (next: Record<string, string | null>) => setParams((current) => {
        const out = new URLSearchParams(current);
        for (const [k, v] of Object.entries(next)) {
            if (v == null) out.delete(k); else out.set(k, v);
        }
        return out;
    });

    return (
        <div className="page">
            <div className="page-head">
                <div>
                    <h1 className="page-title">Reports</h1>
                    <div className="page-sub">The company's monthly and annual reports, in black and white for printing</div>
                </div>
                <div className="page-actions">
                    <Segmented aria-label="Report" value={kind} onChange={(k) => go({ kind: k === "annual" ? "annual" : null, year: null, month: null })}
                        options={[{ value: "monthly", label: "Monthly" }, { value: "annual", label: "Annual" }]} />
                    {kind === "monthly" && (
                        <>
                            {year !== thisYear && <button className="btn" onClick={() => go({ year: null, month: null })}>This year</button>}
                            <button className="btn btn-quiet" aria-label="Previous year" disabled={year <= FIRST_YEAR} onClick={() => go({ year: String(year - 1), month: null })}><Icon name="chevronLeft" /></button>
                            <b className="rp-year" aria-live="polite">{year}</b>
                            <button className="btn btn-quiet" aria-label="Next year" disabled={year >= thisYear} onClick={() => go({ year: String(year + 1), month: null })}><Icon name="chevronRight" /></button>
                        </>
                    )}
                </div>
            </div>

            {kind === "monthly"
                ? <Monthly year={year} thisMonth={thisMonth} asked={params.get("month")} onMonth={(m) => go({ month: m })} />
                : <Annual thisYear={thisYear} year={year} onYear={(y) => go({ year: String(y) })} />}
        </div>
    );
}

function Monthly({ year, thisMonth, asked, onMonth }: { year: number; thisMonth: string; asked: string | null; onMonth: (month: string) => void }) {
    const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`).filter((m) => m <= thisMonth).reverse();
    const month = asked && months.includes(asked) ? asked : months.find((m) => m < thisMonth) ?? months[0];
    useOnScreen({ tab: "monthly", from: firstDay(month), to: month === thisMonth ? companyToday() : monthEnd(month) });
    const figures = useCompanyYear(year);
    const byMonth = new Map((figures.data ?? []).map((m) => [m.month.slice(0, 7), m]));
    return (
        <div className="rp-layout">
            <div className="panel rp-months">
                <div className="panel-head"><div className="panel-title">Monthly reports</div></div>
                {loadFailed(figures) ? <div className="panel-body"><LoadError error={figures.error} retry={() => figures.refetch()} what="the months" /></div> : (
                    <ul className="rp-list" aria-label="Months">
                        {months.map((m) => {
                            const f = byMonth.get(m);
                            return (
                                <li key={m}>
                                    <button type="button" className={cx("rp-month", m === month && "on")} aria-current={m === month ? "true" : undefined} onClick={() => onMonth(m)}>
                                        <span className="rp-name">{MONTHS_LONG[partsOf(firstDay(m)).month]}{m === thisMonth && <em> · in progress</em>}</span>
                                        <span className="rp-fig">{f ? <>{money.fmt(f.revenue)} <i>revenue</i></> : figures.isPending ? "…" : "-"}</span>
                                        <span className="rp-fig">{f ? <>{money.fmt(f.netProfit)} <i>net</i></> : ""}</span>
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </div>
            <Preview url={MONTHLY} params={{ month: firstDay(month) }} title={monthName(month)} fileName={`monthly-report-${month}.pdf`}
                sub={month === thisMonth ? "In progress: the figures run to today." : "Monthly report"} />
        </div>
    );
}

function Annual({ thisYear, year, onYear }: { thisYear: number; year: number; onYear: (year: number) => void }) {
    const years = Array.from({ length: YEARS_LISTED }, (_, i) => thisYear - i).filter((y) => y >= FIRST_YEAR);
    useOnScreen({ tab: "annual", from: `${year}-01-01`, to: year === thisYear ? companyToday() : `${year}-12-31` });
    const name = year === thisYear ? `${year} to date` : String(year);
    return (
        <div className="rp-layout">
            <div className="panel rp-months">
                <div className="panel-head"><div className="panel-title">Annual reports</div></div>
                <ul className="rp-list" aria-label="Years">
                    {years.map((y) => <YearRow key={y} year={y} current={y === thisYear} on={y === year} onPick={() => onYear(y)} />)}
                </ul>
            </div>
            <Preview url={ANNUAL} params={{ year }} title={name} fileName={`annual-report-${year}.pdf`}
                sub={year === thisYear ? "In progress: January 1 to today." : "Annual report, January to December"} />
        </div>
    );
}

/** A year in the annual list, with its revenue and net profit added up from its months. */
function YearRow({ year, current, on, onPick }: { year: number; current: boolean; on: boolean; onPick: () => void }) {
    const figures = useCompanyYear(year);
    const revenue = (figures.data ?? []).reduce((s, m) => s + m.revenue, 0);
    const net = (figures.data ?? []).reduce((s, m) => s + m.netProfit, 0);
    return (
        <li>
            <button type="button" className={cx("rp-month", on && "on")} aria-current={on ? "true" : undefined} onClick={onPick}>
                <span className="rp-name">{year}{current && <em> · to date</em>}</span>
                <span className="rp-fig">{figures.data ? <>{money.fmt(revenue)} <i>revenue</i></> : figures.isPending ? "…" : "-"}</span>
                <span className="rp-fig">{figures.data ? <>{money.fmt(net)} <i>net</i></> : ""}</span>
            </button>
        </li>
    );
}

/** The chosen report as the PDF it prints as, with Print and Download. */
function Preview({ url, params, title, sub, fileName }: { url: string; params: Record<string, string | number>; title: string; sub: string; fileName: string }) {
    const pdf = useReportPdf(url, params);
    const [busy, setBusy] = useState<"print" | "download" | null>(null);

    async function act(what: "print" | "download") {
        setBusy(what);
        try {
            if (what === "print") await printFile(url, params, fileName);
            else await downloadFile(url, fileName, params);
        } catch (e) {
            toast({ text: what === "print" ? "The report wasn't printed" : "The report wasn't downloaded", sub: errorMessage(e), icon: "alert" });
        } finally {
            setBusy(null);
        }
    }

    return (
        <div className="panel rp-preview">
            <div className="panel-head">
                <div>
                    <div className="panel-title">{title}</div>
                    <div className="panel-sub">{sub}</div>
                </div>
                <div className="row" style={{ gap: 6 }}>
                    <button className="btn" disabled={busy != null} onClick={() => void act("download")}><Icon name="download" />{busy === "download" ? "Downloading…" : "Download"}</button>
                    <button className="btn btn-primary" disabled={busy != null} onClick={() => void act("print")}><Icon name="print" />{busy === "print" ? "Preparing…" : "Print"}</button>
                </div>
            </div>
            <div className="rp-frame">
                {loadFailed(pdf) ? <div className="panel-body"><LoadError error={pdf.error} retry={() => pdf.refetch()} what="the report" /></div>
                    : pdf.address ? <iframe title={`${title} report`} src={pdf.address} />
                        : <div className="panel-body"><SkeletonLines lines={10} /><p className="muted rp-wait">Making the report…</p></div>}
            </div>
        </div>
    );
}
