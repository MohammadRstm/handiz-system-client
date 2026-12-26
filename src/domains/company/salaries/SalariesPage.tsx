import { useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { downloadFile, fetchBlob, printFile, saveBlob } from "@/api/download";
import { errorMessage } from "@/api/errors";
import type { Domain } from "@/app/permissions/permissions";
import { usePermissions } from "@/app/permissions/usePermissions";
import { AREAS } from "@/app/routing/areas";
import Pager from "@/shared/components/Data-Tables/Pager";
import { KpiStrip } from "@/shared/components/Data/Kpi";
import Empty from "@/shared/components/Feedback/Empty";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { toast } from "@/shared/components/Feedback/toast";
import { ChipGroup, SearchInput, Segmented } from "@/shared/components/Forms/Filters";
import { PersonAvatar } from "@/shared/components/Identity/People";
import { money } from "@/shared/format/money";
import { monthEnd } from "@/shared/format/periods";
import { addMonths, companyToday, fmtDate, fmtDateY, fmtH, fmtMonthY } from "@/shared/format/time";
import useDebounce from "@/shared/hooks/useDebounce";
import Icon from "@/shared/icons/Icon";
import { hasFixedSalary } from "@/domains/design/pay/payRules";
import type { Schemas } from "@/api/types";
import { Banner } from "@/shared/components/Data/Bits";
import SalaryDrawer, { LinkedSalaryDrawer } from "./SalaryDrawer";
import SalaryAdvances from "./SalaryAdvances";
import SalaryYear from "./SalaryYear";
import { useSalaries, type SalaryRole, type SalaryRow } from "./salariesApi";
import { clickable } from "@/shared/utils/clickable";
import { loadFailed } from "@/api/queryState";
import HelpHint from "@/domains/shared/help/HelpHint";
import { useOnScreen } from "@/shared/utils/protonScreen";
import { spotProps } from "@/shared/utils/protonSpot";

const PAGE = 10;
const cash = (v: number, cur: string, cents = false) => money.exact(v, cur, cents ? { cents: true } : undefined);
const hrs = (m: number) => (m ? fmtH(m) : "-");

/** Flagged (a closed month still short), behind (this month so far), excused, or nothing. */
function ShortCell({ row: r }: { row: SalaryRow }) {
    const short = r.shortMinutes ?? 0;
    if (r.expectedMinutes == null) return <span className="muted">-</span>;
    if (r.excusedMinutes > 0 && r.excusedMinutes >= r.expectedMinutes) return <span className="badge">Excused</span>;
    if (r.flagged) return <span className="hl-flag" title="Finished the month short of their scheduled hours">Short {fmtH(short)}</span>;
    if (r.behind) return <span className="hl-behind" title="Behind on their hours so far this month">{fmtH(short)} behind</span>;
    return r.excusedMinutes ? <span className="muted" style={{ fontSize: "11.5px" }}>{fmtH(r.excusedMinutes)} excused</span> : <span className="muted">-</span>;
}

/** A month asked for in the address (a month-end notice links here), never a future one. */
function monthOf(asked: string | null, thisMonth: string) {
    return asked && /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) && asked <= thisMonth ? asked : thisMonth;
}

/** A year asked for in the address, never a future one. */
function yearOf(asked: string | null, thisYear: number) {
    const year = asked && /^\d{4}$/.test(asked) ? Number(asked) : thisYear;
    return year >= 2000 && year <= thisYear ? year : thisYear;
}

/** "Nadia Karam (admin), Omar Saad and 2 more" */
function someone(people: Schemas["PersonWithoutPayResponse"][]) {
    const named = people.slice(0, 3).map((p) => (hasFixedSalary(p.role) ? `${p.name} (${p.role === "super_admin" ? "super admin" : p.role === "staff" ? "support staff" : "admin"})` : p.name));
    const more = people.length - named.length;
    return more ? `${named.join(", ")} and ${more} more` : named.length > 1 ? `${named.slice(0, -1).join(", ")} and ${named[named.length - 1]}` : named[0];
}

const EXPLAIN_KEY = "hourline.salaries.explain";

/** Whether this browser was left with the pay explanation under "Employees" open (it is, until someone hides it). */
function readExplain() {
    try {
        return localStorage.getItem(EXPLAIN_KEY) !== "hidden";
    } catch {
        return true;
    }
}

/**
 * What each person is owed for a month (the prototype's P.CompanySalaries): hours from their work entries,
 * pay from their pay records, the hours rule's shortfalls and excuses. Separate from project labour cost.
 */
export default function SalariesPage() {
    const permissions = usePermissions();
    const [params, setParams] = useSearchParams();
    const today = companyToday();
    const thisMonth = today.slice(0, 7);
    const thisYear = Number(today.slice(0, 4));
    const byYear = params.get("view") === "year";
    const byAdvances = params.get("view") === "advances";
    // &advance={id} opens one advance (a notification links to it)
    const openAdvance = Number(params.get("advance")) || null;
    const month = monthOf(params.get("month"), thisMonth);
    const year = yearOf(params.get("year"), thisYear);
    const [domain, setDomain] = useState<Domain | "all">("all");
    const [role, setRole] = useState<SalaryRole | "all">("all");
    const [q, setQ] = useState("");
    const [explain, setExplain] = useState(readExplain);
    const [page, setPage] = useState(1);
    const [open, setOpen] = useState<SalaryRow | null>(null);
    const [exporting, setExporting] = useState(false);
    const anchor = useRef<HTMLDivElement>(null);
    const search = useDebounce({ value: q.trim(), debounceTimeMs: 250 });
    const domains = (["design", "execution"] as Domain[]).filter((d) => permissions.canSeeDomain(d));
    const filters = { month, domain: domain === "all" ? null : domain, role: role === "all" ? null : role, search };
    const salaries = useSalaries({ ...filters, page, pageSize: PAGE });
    const filtered = domain !== "all" || role !== "all" || !!search;
    // "4 of 13": everyone's count, only asked for while a filter narrows the list
    const everyone = useSalaries({ month, domain: null, role: null, search: "", page: 1, pageSize: 1 }, filtered);
    const r = salaries.data;
    const isThisMonth = month === thisMonth;
    useOnScreen(byAdvances ? { tab: "advances" } : byYear ? { tab: "annual", from: `${year}-01-01`, to: year === thisYear ? today : `${year}-12-31` }
        : { tab: "monthly", from: `${month}-01`, to: isThisMonth ? today : monthEnd(month) });
    const rows = r?.rows.items ?? [];
    const total = r?.rows.totalCount ?? 0;
    const pages = Math.max(1, Math.ceil(total / PAGE));
    const sum = r?.summary;
    const totals = [...(r?.totals ?? [])].sort((a, b) => (a.currency === "USD" ? -1 : b.currency === "USD" ? 1 : a.currency.localeCompare(b.currency)));
    const ruled = sum?.expectedMinutes != null;
    const otPaid = sum ? sum.overtimeMinutes - sum.madeUpMinutes : 0;
    const multiplier = r?.overtimeMultiplier ?? 1;
    // ?person={id} opens their month (Proton fills an excuse there)
    const linkedPerson = Number(params.get("person")) || null;
    const closeLinked = () => { params.delete("person"); params.delete("give"); setParams(params, { replace: true }); };

    const goMonth = (m: string) => { setPage(1); setParams(m === thisMonth ? {} : { month: m }, { replace: true }); };
    const goYear = (y: number) => setParams(y === thisYear ? { view: "year" } : { view: "year", year: String(y) }, { replace: true });
    const goAdvances = () => setParams({ view: "advances" }, { replace: true });
    const openOneAdvance = (id: number | null) => setParams(id == null ? { view: "advances" } : { view: "advances", advance: String(id) }, { replace: true });
    const filter = (next: () => void) => { next(); setPage(1); };
    // what comes off for salary advances shows up once anyone has one that month (any page, not only this one)
    const hasAdvances = rows.some((x) => x.advanceRepayment != null) || totals.some((t) => t.advanceRepayment > 0);
    const advances = r?.advances;
    function toggleExplain() {
        const next = !explain;
        setExplain(next);
        try {
            localStorage.setItem(EXPLAIN_KEY, next ? "shown" : "hidden");
        } catch {
            // private window: this visit only
        }
    }
    const filterBar = (
        <div className="filters">
            {domains.length > 1 && (
                <Segmented aria-label="Business" value={domain} onChange={(v) => filter(() => setDomain(v))}
                    options={[{ value: "all" as const, label: "All" }, ...domains.map((d) => ({ value: d, label: AREAS[d].label }))]} />
            )}
            <ChipGroup aria-label="Role" value={role} onChange={(v) => filter(() => setRole(v))} options={[
                { value: "all", label: "Everyone" }, { value: "super_admin", label: "Super admins" }, { value: "admin", label: "Admins" }, { value: "employee", label: "Employees" },
                { value: "staff", label: "Support staff" },
            ]} />
            <SearchInput value={q} onChange={(v) => filter(() => setQ(v))} placeholder="Search by name or email" width={240} />
            {r && !byYear && <span className="muted" style={{ fontSize: 12 }}>{total} of {filtered ? (everyone.data?.rows.totalCount ?? total) : total}</span>}
        </div>
    );

    async function exportCsv() {
        setExporting(true);
        try {
            const { blob, fileName } = await fetchBlob("/company/salaries/export", { month, domain: filters.domain, role: filters.role, search: search || null });
            const name = fileName ?? `salaries-${month}.csv`;
            saveBlob(blob, name);
            toast({ text: `Exported ${total} employee${total === 1 ? "" : "s"}`, sub: `${name} · every page, as filtered`, icon: "download" });
        } catch (e) {
            toast({ text: "The salaries weren't exported", sub: errorMessage(e), icon: "alert" });
        } finally {
            setExporting(false);
        }
    }

    // the PDF of the month as filtered, saved or printed; the same people and figures as the CSV
    async function pdf(print: boolean) {
        setExporting(true);
        const query = { month, domain: filters.domain, role: filters.role, search: search || null };
        try {
            if (print) await printFile("/company/salaries/pdf", query, `salaries-${month}.pdf`);
            else await downloadFile("/company/salaries/pdf", `salaries-${month}.pdf`, query);
        } catch (e) {
            toast({ text: print ? "The salaries weren't printed" : "The salaries PDF wasn't downloaded", sub: errorMessage(e), icon: "alert" });
        } finally {
            setExporting(false);
        }
    }

    return (
        <div className="page">
            <div className="page-head">
                <div>
                    <h1 className="page-title">Salaries</h1>
                    <div className="page-sub">What each employee is owed for the month - hours from their work entries, pay from their pay records. Separate from project labour cost.</div>
                </div>
                <div className="page-actions">
                    <Segmented aria-label="Show" value={byAdvances ? "advances" : byYear ? "year" : "month"}
                        onChange={(v) => (v === "year" ? goYear(Number(month.slice(0, 4))) : v === "advances" ? goAdvances() : goMonth(thisMonth))}
                        options={[{ value: "month", label: "Month" }, { value: "year", label: "Year" }, { value: "advances", label: "Advances" }]} />
                    {byAdvances ? null : byYear ? (
                        <div className="row" style={{ gap: 4 }}>
                            <button className="icon-btn" aria-label="Previous year" disabled={year <= 2000} onClick={() => goYear(year - 1)}><Icon name="chevronLeft" /></button>
                            <b style={{ minWidth: 60, textAlign: "center" }}>{year}</b>
                            <button className="icon-btn" aria-label="Next year" disabled={year >= thisYear} onClick={() => goYear(year + 1)}><Icon name="chevronRight" /></button>
                        </div>
                    ) : (
                        <>
                            <div className="row" style={{ gap: 4 }}>
                                <button className="icon-btn" aria-label="Previous month" onClick={() => goMonth(addMonths(month, -1))}><Icon name="chevronLeft" /></button>
                                <b style={{ minWidth: 130, textAlign: "center" }}>{fmtMonthY(month)}</b>
                                <button className="icon-btn" aria-label="Next month" disabled={isThisMonth} onClick={() => goMonth(addMonths(month, 1))}><Icon name="chevronRight" /></button>
                            </div>
                            {isThisMonth && <span className="badge badge-hold">In progress · to {fmtDate(today)}</span>}
                            <button className="btn" disabled={!total || exporting} onClick={exportCsv}><Icon name="download" />Export CSV</button>
                            <button className="btn" disabled={!total || exporting} onClick={() => pdf(false)}><Icon name="download" />Download PDF</button>
                            <button className="btn" disabled={!total || exporting} onClick={() => pdf(true)}><Icon name="print" />Print</button>
                        </>
                    )}
                </div>
            </div>

            {byAdvances ? <SalaryAdvances openId={openAdvance} onOpen={openOneAdvance} /> : byYear ? (
                <div className="panel">
                    <div className="panel-head">
                        <div className="grow">
                            <div className="panel-title">{year}, month by month</div>
                            <div className="panel-sub">What each person was owed every month{year === thisYear ? ", this month so far" : ""}. Open a month for how it adds up.</div>
                        </div>
                    </div>
                    <div className="panel-body">
                        {filterBar}
                        <SalaryYear year={year} domain={filters.domain} role={filters.role} search={search} onMonth={goMonth} />
                    </div>
                </div>
            ) : loadFailed(salaries) ? <div className="panel"><div className="panel-body"><LoadError error={salaries.error} retry={() => salaries.refetch()} what="the salaries" /></div></div> : (
                <>
                    <KpiStrip loading={!r} items={[
                        ...(totals.length ? totals : [{ currency: "USD", total: 0, basePay: 0, overtimePay: 0, earnedSoFar: 0 }]).map((t) => ({
                            key: `pay-${t.currency}`, label: `${isThisMonth ? "Earned so far" : "To pay"}${totals.length > 1 ? ` · ${t.currency}` : ""}`,
                            value: cash(isThisMonth ? t.earnedSoFar : t.total, t.currency),
                            sub: isThisMonth
                                ? <span>of {cash(t.total, t.currency)} for the full month, as things stand</span>
                                : <span>{cash(t.basePay, t.currency)} base · {cash(t.overtimePay, t.currency)} overtime</span>,
                        })),
                        { key: "people", label: "Employees", value: String(sum?.people ?? 0), sub: <span>on a monthly salary</span> },
                        {
                            key: "hours", label: "Hours worked", value: fmtH((sum?.normalMinutes ?? 0) + (sum?.overtimeMinutes ?? 0)),
                            sub: <span>{fmtH(sum?.normalMinutes ?? 0)} in schedule · <span className="ot-text">{fmtH(sum?.overtimeMinutes ?? 0)} overtime</span>{sum?.madeUpMinutes ? ` · ${fmtH(sum.madeUpMinutes)} made up` : ""}</span>,
                        },
                        ...(ruled && sum ? [{
                            key: "short", label: isThisMonth ? "Behind so far" : "Short on hours", value: String(sum.shortPeople),
                            sub: <span className={sum.shortPeople ? "down" : ""}>{sum.shortPeople ? `${fmtH(sum.shortMinutes)}${isThisMonth ? " behind in total" : " short, flagged"}` : "everyone worked their hours"}</span>,
                        }] : []),
                        { key: "rate", label: "Overtime rate", value: `×${multiplier}`, sub: <span>{multiplier === 1 ? "the overtime rate as it is" : "of the overtime rate"}</span> },
                        ...(advances?.left ?? []).map((l) => ({
                            key: `advance-left-${l.currency}`, label: `Advances still to repay${(advances?.left.length ?? 0) > 1 ? ` · ${l.currency}` : ""}`,
                            value: cash(l.amount, l.currency),
                            sub: <span>{advances?.unsettled ? `${advances.unsettled} left unsettled` : "still coming off pay"}</span>,
                        })),
                        ...(advances && advances.pending > 0 ? [{
                            key: "advance-requests", label: "Advance requests", value: String(advances.pending),
                            sub: <button type="button" className="link" onClick={goAdvances}>Open the Advances view</button>,
                        }] : []),
                    ]} />

                    <div className="panel mt" ref={anchor} {...spotProps("salaries_employees")}>
                        <div className="panel-head">
                            <div className="grow">
                                <div className="panel-title">Employees</div>
                                {explain && <div className="panel-sub">
                                    Everyone owes their scheduled hours each month. Overtime first makes up any hours short (paid as normal), the rest is paid as overtime;
                                    a salary loses the hours still short at the end of the month. Everyone is paid a monthly salary, whatever the month's length, each working day at the salary in force that day;
                                    an hour of it is the salary ÷ the month's paid hours, and overtime is paid at the rate set with the pay (the salary ÷ 184 unless set otherwise).
                                    From November 2026 a salary's overtime is paid only for the hours counted past 184 in the month (everything logged plus paid leave),
                                    or past the month's expected hours when those are more. Admins and super admins are paid a fixed salary.
                                </div>}
                            </div>
                            <div className="panel-tools">
                                <button className="btn btn-sm btn-quiet" aria-expanded={explain} onClick={() => toggleExplain()}>
                                    <Icon name={explain ? "chevronUp" : "help"} />{explain ? "Hide explanation" : "How pay is worked out"}
                                </button>
                            </div>
                        </div>
                        <div className="panel-body">
                            {r && r.withoutPay.length > 0 && (
                                <Banner tone="hold" icon="alert">
                                    No pay is set for {someone(r.withoutPay)}, so they aren't listed. Set it from their profile
                                    {r.withoutPay.some((p) => hasFixedSalary(p.role)) ? " - admins and super admins need their monthly salary" : ""}.
                                </Banner>
                            )}
                            {filterBar}
                            {!r ? <SkeletonLines lines={8} /> : (
                                <>
                                    <div className="tbl-wrap">
                                        <table className="tbl">
                                            <thead>
                                                <tr>
                                                    <th>Employee</th>
                                                    <th className="r">Month's hours<HelpHint article="hours-balance" label="month's hours">The hours all of the month's working days ask for, from the day they joined.</HelpHint></th>
                                                    <th className="r">{isThisMonth ? "Expected so far" : "Expected"}<HelpHint article="hours-balance" label="expected">{isThisMonth ? "The hours their working days ask for up to yesterday: today counts once it has ended." : "The hours their working days asked for this month."}</HelpHint></th>
                                                    <th className="r" title={isThisMonth ? "Logged inside their scheduled hours, up to yesterday like Expected so far: today counts once it has ended" : "Logged inside their scheduled hours"}>In hours</th>
                                                    <th className="r">Made up<HelpHint article="hours-balance" label="made up">Overtime that covered missing hours, paid as normal hours.</HelpHint></th>
                                                    <th className="r">Overtime<HelpHint article="overtime" label="overtime">Overtime logged, after making up missing hours. A salary is paid only what is past its threshold: see Overtime pay.</HelpHint></th>
                                                    <th>Short<HelpHint article="deductions" label="short">Hours still missing. On a monthly salary they come off the pay once the month ends, unless excused.</HelpHint></th>
                                                    <th className="r">Base pay<HelpHint article="pay" label="base pay">The month's pay as a monthly amount: the salary.</HelpHint></th>
                                                    <th className="r">Hourly pay<HelpHint article="pay" label="hourly pay">What an hour is worth this month: a salary ÷ the month's paid hours, so it changes with the number of working days. In a month whose pay changed, the days' rates together.</HelpHint></th>
                                                    <th className="r">Overtime pay<HelpHint article="pay" label="overtime pay">At the overtime rate × the multiplier. A salary is paid only the overtime counted past its threshold (184 hours, or the month's expected hours if more): everything logged plus paid leave.</HelpHint></th>
                                                    <th className="r">To pay<HelpHint article="pay" label="to pay">What they are owed. While the month runs, a salary shows what it has earned so far, with the full month under it.</HelpHint></th>
                                                    {hasAdvances && (
                                                        <>
                                                            <th className="r">Advance<HelpHint article="pay" label="advance">What comes off this month for salary advances.</HelpHint></th>
                                                            <th className="r">To hand over<HelpHint article="pay" label="to hand over">To pay less the advance: the cash to hand over.</HelpHint></th>
                                                        </>
                                                    )}
                                                    <th />
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {rows.map((row) => <SalaryLine key={row.userId} row={row} running={isThisMonth} advances={hasAdvances} onOpen={() => setOpen(row)} />)}
                                            </tbody>
                                            {total > 0 && sum && (
                                                <tfoot>
                                                    <tr className="tfoot-head">
                                                        <th>Totals</th>
                                                        <th className="r">Month's hours</th><th className="r">{isThisMonth ? "Expected so far" : "Expected"}</th><th className="r">In hours</th><th className="r">Made up</th><th className="r">Overtime</th><th>Short</th>
                                                        <th colSpan={2} /><th className="r">Overtime pay</th><th className="r">To pay</th>
                                                        {hasAdvances && <><th className="r">Advance</th><th className="r">To hand over</th></>}
                                                        <th />
                                                    </tr>
                                                    {totals.map((t, i) => (
                                                        <tr key={t.currency} className="tfoot-row">
                                                            <td>
                                                                <b>Total{totals.length > 1 ? ` · ${t.currency}` : ""}</b>
                                                                <div className="muted" style={{ fontSize: 11, fontWeight: 400 }}>
                                                                    all {sum.people} {domain === "all" ? "" : `${AREAS[domain].label} `}employee{sum.people === 1 ? "" : "s"}
                                                                    {search ? ` matching “${search}”` : ""}{pages > 1 ? `, across ${pages} pages` : ""} · {fmtMonthY(month)}
                                                                </div>
                                                            </td>
                                                            {i === 0 ? (
                                                                <>
                                                                    <td className="r mono">{fmtH(sum.expectedFullMonthMinutes ?? 0)}</td>
                                                                    <td className="r mono">{fmtH(sum.expectedMinutes ?? 0)}</td>
                                                                    <td className="r mono">{fmtH(sum.normalMinutes)}</td>
                                                                    <td className="r mono">{fmtH(sum.madeUpMinutes)}</td>
                                                                    <td className="r mono ot-text">{fmtH(otPaid)}</td>
                                                                    <td className={sum.shortMinutes ? "down mono" : "mono"}>{sum.shortMinutes ? fmtH(sum.shortMinutes) : "-"}</td>
                                                                </>
                                                            ) : <td colSpan={6} />}
                                                            <td colSpan={2} />
                                                            <td className="r mono">
                                                                {cash(t.overtimePay, t.currency)}
                                                                {i === 0 && sum.overtimePaidMinutes !== otPaid && <div className="muted" style={{ fontSize: "10.5px", fontWeight: 400 }}>{fmtH(sum.overtimePaidMinutes)} paid</div>}
                                                            </td>
                                                            <td className="r mono" style={{ fontWeight: 700 }}>
                                                                {cash(isThisMonth ? t.earnedSoFar : t.total, t.currency)}
                                                                {isThisMonth && <div className="muted" style={{ fontSize: "10.5px", fontWeight: 400 }}>of {cash(t.total, t.currency)} full month</div>}
                                                            </td>
                                                            {hasAdvances && (
                                                                <>
                                                                    <td className="r mono">{t.advanceRepayment > 0 ? `−${cash(t.advanceRepayment, t.currency)}` : <span className="muted">-</span>}</td>
                                                                    <td className="r mono" style={{ fontWeight: 700 }}>{cash(t.toHandOver, t.currency)}</td>
                                                                </>
                                                            )}
                                                            <td />
                                                        </tr>
                                                    ))}
                                                </tfoot>
                                            )}
                                        </table>
                                    </div>
                                    {total === 0 && (filtered
                                        ? <Empty art="search" title="No employees match" text="Try another business, role or search." />
                                        : <Empty art="search" title={`Nobody was paid in ${fmtMonthY(month)}`} text="People appear here once their pay is set." />)}
                                    <Pager page={Math.min(page, pages)} pageSize={PAGE} total={total} onPage={setPage} anchor={anchor} />
                                </>
                            )}
                        </div>
                    </div>
                </>
            )}
            {open ? <SalaryDrawer row={open} month={month} multiplier={multiplier} onClose={() => setOpen(null)} />
                : linkedPerson != null && <LinkedSalaryDrawer userId={linkedPerson} month={month} multiplier={multiplier} onClose={closeLinked} giveAdvance={params.get("give") === "1"} />}
        </div>
    );
}

function SalaryLine({ row: r, running, advances, onOpen }: { row: SalaryRow; running: boolean; advances: boolean; onOpen: () => void }) {
    const ruled = r.expectedMinutes != null;
    const otLogged = r.overtimeMinutes + r.madeUpMinutes;
    // a salary while the month runs: what it has earned so far, with the full month as things stand
    const accruing = running && r.fullMonthEstimate != null;
    const paidHours = r.hourlyRate > 0 ? Math.round(r.monthlyPay / r.hourlyRate) : 0;
    return (
        <tr className="click" {...clickable(onOpen)}>
            <td>
                <div className="row" style={{ gap: 9, minWidth: 0 }}>
                    <PersonAvatar person={{ id: r.userId, name: r.name, photoFileId: r.photoFileId, domain: r.domain }} size={28} />
                    <div style={{ minWidth: 0 }}>
                        <div className="trunc" style={{ fontWeight: 600 }}>{r.name}</div>
                        <div className="muted trunc" style={{ fontSize: "11.5px" }}>{r.role === "staff" ? "Support staff" : `${r.domain ? AREAS[r.domain as Domain]?.label ?? r.domain : "Company"} · ${r.email}`}</div>
                    </div>
                </div>
            </td>
            {r.tracksHours ? (
                <>
                    <td className="r mono">{ruled ? hrs(r.expectedFullMonthMinutes ?? 0) : "-"}</td>
                    <td className="r mono">{ruled ? hrs(r.expectedMinutes ?? 0) : "-"}</td>
                    <td className="r mono">{hrs(r.normalMinutes)}</td>
                    <td className="r mono">{r.madeUpMinutes ? fmtH(r.madeUpMinutes) : "-"}</td>
                    <td className={r.overtimeMinutes ? "r mono ot-text" : "r mono"}>
                        {hrs(r.overtimeMinutes)}
                        {r.madeUpMinutes > 0 && <div className="muted" style={{ fontSize: "10.5px", fontFamily: "inherit" }}>of {fmtH(otLogged)} logged</div>}
                    </td>
                    <td><ShortCell row={r} /></td>
                </>
            ) : <td className="r muted" colSpan={6}>hours not tracked</td>}
            <td className="r mono nowrap">
                {cash(r.monthlyPay, r.currency)}
                <div className="muted" style={{ fontSize: "10.5px", fontFamily: "inherit" }}>
                    {hasFixedSalary(r.role) ? "fixed salary" : "monthly salary"}{r.payChanged ? ", changed" : ""}
                </div>
            </td>
            <td className="r mono nowrap" title={r.payChanged
                ? "The pay changed this month: each working day at the salary in force that day, so an hour is the days' rates together"
                : `${cash(r.monthlyPay, r.currency)} ÷ ${paidHours} paid hours this month`}>
                {cash(r.hourlyRate, r.currency, true)}/h
                <div className="muted" style={{ fontSize: "10.5px", fontFamily: "inherit" }}>{r.payChanged ? "the days' rates together" : `÷ ${paidHours}h this month`}</div>
            </td>
            <td className="r mono">
                {r.overtimePay ? cash(r.overtimePay, r.currency) : "-"}
                {r.overtimeThresholdMinutes != null && r.overtimeMinutes > 0 && (
                    <div className="muted" style={{ fontSize: "10.5px", fontFamily: "inherit" }} title="A salary is paid only the overtime counted past its threshold: everything logged plus paid leave">
                        {r.overtimePaidMinutes ? `${fmtH(r.overtimePaidMinutes)} past ${fmtH(r.overtimeThresholdMinutes)}` : `under ${fmtH(r.overtimeThresholdMinutes)}`} · {fmtH(r.countedMinutes ?? 0)} counted
                    </div>
                )}
            </td>
            <td className="r mono nowrap" style={{ fontWeight: 700 }}>
                {cash(accruing ? r.earnedSoFar : r.total, r.currency)}
                {accruing && <div className="muted" style={{ fontSize: "10.5px", fontWeight: 400, fontFamily: "inherit" }}>so far · {cash(r.fullMonthEstimate ?? r.total, r.currency)} full month</div>}
                {r.proRated && (
                    <div className="muted" style={{ fontSize: "10.5px", fontWeight: 400, fontFamily: "inherit" }} title={r.leftOn ? `Left ${fmtDateY(r.leftOn)}` : "Employed for part of the month"}>
                        pro-rated · {r.workingDaysPaid}/{r.workingDays} days
                    </div>
                )}
                {r.deduction > 0 && <div className="down" style={{ fontSize: "10.5px", fontWeight: 400 }}>−{cash(r.deduction, r.currency)} {r.flagged ? "short" : "unpaid"}</div>}
            </td>
            {advances && (
                <>
                    <td className="r mono nowrap">{r.advanceRepayment != null ? `−${cash(r.advanceRepayment, r.currency)}` : <span className="muted">-</span>}</td>
                    <td className="r mono nowrap" style={{ fontWeight: 700 }}>{cash(r.toHandOver, r.currency)}</td>
                </>
            )}
            <td className="r"><button className="btn btn-sm" onClick={(e) => { e.stopPropagation(); onOpen(); }}>View details</button></td>
        </tr>
    );
}
