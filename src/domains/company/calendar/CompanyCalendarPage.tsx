import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { loadFailed } from "@/api/queryState";
import { P } from "@/app/permissions/codes";
import { usePermissions } from "@/app/permissions/usePermissions";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { plural } from "@/shared/format/labels";
import { addMonths, companyToday, DAYS, fmtDayDateY, fmtH, MONTHS_LONG, partsOf } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import { cx } from "@/shared/utils/cx";
import { holidayMonths, linkedMonth, monthGrid } from "../../shared/holidays/holidayCalendar";
import { holidayDays, holidayFromLabel, useHolidays, type Holiday } from "../../shared/holidays/holidaysApi";
import HolidayModal from "../holidays/HolidayModal";
import { CALENDAR_FIRST_YEAR, shadeOf, useCalendarYear } from "./companyCalendarApi";
import DayModal from "./DayModal";

type DayTotal = { minutes: number; people: number; off: number };

/**
 * The company calendar (company:view): a year of Design hours across every project, each day a shade of green the
 * darker the more hours, the company holidays in red, and the days someone was on time off in yellow (half green, half
 * yellow when hours were logged too). Execution logs no hours, so it has none here. A month opens on its own
 * (`?month=`), where super admins add holidays; a day opens as the project Timeline's day does, across every project
 * (`?day=`). A holiday link (`?holidays=` from a notification, Proton or search) opens on its month; `?holiday={id}`
 * (Proton) opens that holiday in its month, in its window for those who set holidays.
 */
export default function CompanyCalendarPage() {
    const today = companyToday();
    const thisYear = partsOf(today).year;
    const canSet = usePermissions().has(P.WORKING_TIME_MANAGE);
    const [params, setParams] = useSearchParams();
    const month = linkedMonth(params.get("month")) ?? linkedMonth(params.get("holidays"));
    const yearParam = Number(params.get("year"));
    const year = month ? partsOf(`${month}-01`).year
        : Number.isInteger(yearParam) && yearParam >= CALENDAR_FIRST_YEAR && yearParam <= thisYear + 1 ? yearParam : thisYear;
    const day = /^\d{4}-\d{2}-\d{2}$/.test(params.get("day") ?? "") ? params.get("day") : null;
    const [holiday, setHoliday] = useState<Holiday | "new" | null>(null);

    // ?holiday={id} (Proton): the calendar moves to that holiday's month and, for those who set holidays, opens it
    const linkedId = Number(params.get("holiday")) || null;
    const nearby = [useHolidays(thisYear - 1), useHolidays(thisYear), useHolidays(thisYear + 1)];
    const linkedLoaded = nearby.every((q) => q.data || q.isError);
    const linkedHoliday = linkedId != null ? nearby.flatMap((q) => q.data ?? []).find((h) => h.id === linkedId) ?? null : null;
    const linkedMonthKey = linkedHoliday?.days.length ? [...linkedHoliday.days].sort()[0].slice(0, 7) : null;
    const linkedOpen = linkedHoliday && canSet ? linkedHoliday : null;
    useEffect(() => {
        if (linkedId == null || !linkedLoaded) return;
        setParams((current) => {
            const out = new URLSearchParams(current);
            if (linkedMonthKey && out.get("month") !== linkedMonthKey) out.set("month", linkedMonthKey);
            // the link is spent once the month is shown, unless its window is still to be shown
            if (!linkedOpen) out.delete("holiday");
            return out.toString() === current.toString() ? current : out;
        }, { replace: true });
    }, [linkedId, linkedLoaded, linkedMonthKey, linkedOpen, setParams]);
    const closeHoliday = () => {
        setHoliday(null);
        if (linkedId != null) setParams((current) => { const out = new URLSearchParams(current); out.delete("holiday"); return out; }, { replace: true });
    };

    const work = useCalendarYear(year);
    const holidays = useHolidays(year);
    const totals = useMemo(() => new Map<string, DayTotal>((work.data?.days ?? []).map((d) => [d.day, d])), [work.data]);
    const busiest = useMemo(() => Math.max(0, ...(work.data?.days ?? []).map((d) => d.minutes)), [work.data]);
    const offDays = holidayDays(holidays.data);

    const go = (next: Record<string, string | null>) => setParams((current) => {
        const out = new URLSearchParams(current);
        out.delete("holidays");
        for (const [k, v] of Object.entries(next)) {
            if (v == null) out.delete(k); else out.set(k, v);
        }
        return out;
    });
    const openDay = (key: string) => go({ day: key });
    // the days a day's window moves between: those with work, time off or a holiday
    const marked = useMemo(() => [...new Set([...totals.keys(), ...offDays.keys()])].filter((k) => k.startsWith(String(year))).sort(), [totals, offDays, year]);
    const prevDay = day ? (marked.filter((k) => k < day).pop() ?? null) : null;
    const nextDay = day ? (marked.find((k) => k > day) ?? null) : null;
    const failed = loadFailed(work) ? work : loadFailed(holidays) ? holidays : null;

    return (
        <div className="page">
            <div className="page-head">
                <div>
                    <h1 className="page-title">Calendar</h1>
                    <div className="page-sub">Design hours across every project, and the company holidays</div>
                </div>
                <div className="page-actions">
                    {month ? (
                        <>
                            <button className="btn" onClick={() => go({ month: null, year: String(year) })}><Icon name="chevronLeft" />{year}</button>
                            {month !== today.slice(0, 7) && <button className="btn" onClick={() => go({ month: today.slice(0, 7) })}>Today</button>}
                            <button className="btn btn-quiet" aria-label="Previous month" onClick={() => go({ month: addMonths(month, -1) })}><Icon name="chevronLeft" /></button>
                            <b className="cc-period" aria-live="polite">{MONTHS_LONG[partsOf(`${month}-01`).month]} {year}</b>
                            <button className="btn btn-quiet" aria-label="Next month" onClick={() => go({ month: addMonths(month, 1) })}><Icon name="chevronRight" /></button>
                            {canSet && <button className="btn btn-primary" onClick={() => setHoliday("new")}><Icon name="plus" />Add holiday</button>}
                        </>
                    ) : (
                        <>
                            {year !== thisYear && <button className="btn" onClick={() => go({ year: null })}>This year</button>}
                            <button className="btn btn-quiet" aria-label="Previous year" disabled={year <= CALENDAR_FIRST_YEAR} onClick={() => go({ year: String(year - 1) })}><Icon name="chevronLeft" /></button>
                            <b className="cc-period" aria-live="polite">{year}</b>
                            <button className="btn btn-quiet" aria-label="Next year" disabled={year >= thisYear + 1} onClick={() => go({ year: String(year + 1) })}><Icon name="chevronRight" /></button>
                            {canSet && holidayMonths(year).length > 0 && <button className="btn btn-primary" onClick={() => setHoliday("new")}><Icon name="plus" />Add holiday</button>}
                        </>
                    )}
                </div>
            </div>

            {failed ? <div className="panel"><div className="panel-body"><LoadError error={failed.error} retry={() => failed.refetch()} what="the calendar" /></div></div>
                : !work.data || !holidays.data ? <div className="panel"><div className="panel-body"><SkeletonLines lines={8} /></div></div>
                    : (
                        <>
                            <Summary year={year} month={month} totals={totals} holidays={offDays} />
                            {month
                                ? <MonthView month={month} totals={totals} busiest={busiest} holidays={offDays} onDay={openDay} onHoliday={canSet ? setHoliday : undefined} />
                                : (
                                    <div className="cc-year">
                                        {Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`).map((m) => (
                                            <SmallMonth key={m} month={m} totals={totals} busiest={busiest} holidays={offDays} onMonth={() => go({ month: m })} onDay={openDay} />
                                        ))}
                                    </div>
                                )}
                            <Legend />
                        </>
                    )}

            {day && <DayModal day={day} prev={prevDay} next={nextDay} onDay={openDay} onClose={() => go({ day: null })} />}
            {(holiday || linkedOpen) && <HolidayModal holiday={(holiday ?? linkedOpen) === "new" ? undefined : (holiday ?? linkedOpen) as Holiday} month={month ?? undefined}
                year={holiday === "new" && !month ? year : undefined} onClose={closeHoliday} />}
        </div>
    );
}

/** The hours and holidays of what is shown: the year, or the month. */
function Summary({ year, month, totals, holidays }: { year: number; month: string | null; totals: Map<string, DayTotal>; holidays: Map<string, Holiday> }) {
    const prefix = month ?? String(year);
    const days = [...totals.entries()].filter(([k]) => k.startsWith(prefix));
    const worked = days.filter(([, d]) => d.minutes > 0);
    const minutes = days.reduce((s, [, d]) => s + d.minutes, 0);
    const busiest = days.reduce<[string, DayTotal] | null>((best, d) => (!best || d[1].minutes > best[1].minutes ? d : best), null);
    const offDays = [...holidays.keys()].filter((k) => k.startsWith(prefix)).length;
    const away = days.filter(([, d]) => d.off > 0).length;
    return (
        <div className="cc-summary">
            <div><span className="label">{month ? `${MONTHS_LONG[partsOf(`${month}-01`).month]} ${year}` : year}</span><b>{fmtH(minutes)}</b><span className="muted">logged on {plural(worked.length, "day")}</span></div>
            <div><span className="label">Busiest day</span>{busiest ? <><b>{fmtH(busiest[1].minutes)}</b><span className="muted">{fmtDayDateY(busiest[0])}</span></> : <span className="muted">No hours yet</span>}</div>
            <div><span className="label">Holidays</span><b>{offDays}</b><span className="muted">{offDays === 1 ? "paid day off" : "paid days off"}</span></div>
            <div><span className="label">Time off</span><b>{away}</b><span className="muted">{away === 1 ? "day with someone away" : "days with someone away"}</span></div>
        </div>
    );
}

function Legend() {
    return (
        <div className="cc-legend">
            <span>Less</span>
            {[1, 2, 3, 4].map((l) => <i key={l} className={`cc-swatch lv${l}`} />)}
            <span>More hours</span>
            <span className="cc-legend-gap"><i className="cc-swatch holiday" />Holiday</span>
            <span className="cc-legend-gap"><i className="cc-swatch off" />Time off</span>
            <span className="cc-legend-gap"><i className="cc-swatch off lv2" />Hours and time off</span>
        </div>
    );
}

/** What a day says to a screen reader and on hover. */
function dayLabel(key: string, total: DayTotal | undefined, holiday: Holiday | undefined) {
    const hours = total?.minutes ? `${fmtH(total.minutes)} by ${plural(total.people, "person", "people")}` : "no hours";
    const off = total?.off ? `, ${total.off} on time off` : "";
    const from = holidayFromLabel(holiday, key);
    return `${fmtDayDateY(key)}, ${holiday ? `${holiday.name}${from ? ` ${from}` : ""}, ` : ""}${hours}${off}`;
}

type GridProps = { month: string; totals: Map<string, DayTotal>; busiest: number; holidays: Map<string, Holiday>; onDay: (key: string) => void };

/** A month of the year view: small days shaded by their hours, the holidays in red; its name opens it on its own. */
function SmallMonth({ month, totals, busiest, holidays, onDay, onMonth }: GridProps & { onMonth: () => void }) {
    const today = companyToday();
    const keys = monthGrid(month);
    const minutes = [...totals.entries()].filter(([k]) => k.startsWith(month)).reduce((s, [, d]) => s + d.minutes, 0);
    const name = MONTHS_LONG[partsOf(`${month}-01`).month];
    return (
        <div className="cc-month">
            <button type="button" className="cc-month-title" onClick={onMonth} aria-label={`Open ${name}`}>
                <b>{name}</b><span className="muted mono">{minutes ? fmtH(minutes) : "-"}</span>
            </button>
            <div className="cc-mgrid">
                {keys.slice(0, 7).map((k) => <div key={k} className="cc-wd">{DAYS[partsOf(k).weekday].slice(0, 1)}</div>)}
                {keys.map((k) => {
                    if (!k.startsWith(month)) return <div key={k} className="cc-cell out" />;
                    const total = totals.get(k), holiday = holidays.get(k);
                    const shade = holiday ? 0 : shadeOf(total?.minutes ?? 0, busiest);
                    return (
                        <button key={k} type="button" className={cx("cc-cell", shade > 0 && `lv${shade}`, !holiday && (total?.off ?? 0) > 0 && "off", holiday && "holiday", holidayFromLabel(holiday, k) && "part", k === today && "today")}
                            aria-label={dayLabel(k, total, holiday)} title={dayLabel(k, total, holiday)} onClick={() => onDay(k)}>
                            {partsOf(k).day}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}

/** One month on its own: each day with its hours and people, a holiday named on its day (super admins open it). */
function MonthView({ month, totals, busiest, holidays, onDay, onHoliday }: GridProps & { onHoliday?: (holiday: Holiday) => void }) {
    const today = companyToday();
    const keys = monthGrid(month);
    return (
        <div className="panel"><div className="panel-body">
            <div className="cc-big">
                {keys.slice(0, 7).map((k) => <div key={k} className="mcal-wd">{DAYS[partsOf(k).weekday]}</div>)}
                {keys.map((k) => {
                    if (!k.startsWith(month)) return <div key={k} className="cc-day out" />;
                    const total = totals.get(k), holiday = holidays.get(k);
                    const shade = holiday ? 0 : shadeOf(total?.minutes ?? 0, busiest);
                    return (
                        <div key={k} className={cx("cc-day", shade > 0 && `lv${shade}`, !holiday && (total?.off ?? 0) > 0 && "off", holiday && "holiday", holidayFromLabel(holiday, k) && "part", k === today && "today")}>
                            <button type="button" className="cc-day-open" aria-label={dayLabel(k, total, holiday)} onClick={() => onDay(k)}>
                                <span className="cc-day-num">{partsOf(k).day}{k === today && <span className="cc-today">Today</span>}</span>
                                {total && total.minutes > 0 && <span className="cc-day-hours mono">{fmtH(total.minutes)}</span>}
                                {total && total.minutes > 0 && <span className="cc-day-people">{plural(total.people, "person", "people")}</span>}
                                {total && total.off > 0 && <span className="cc-day-off">{total.off} on time off</span>}
                            </button>
                            {holiday && (onHoliday
                                ? <button type="button" className="mcal-hol" title="Change or remove this holiday" onClick={() => onHoliday(holiday)}>{holiday.name}</button>
                                : <span className="mcal-hol">{holiday.name}</span>)}
                            {holiday && holidayFromLabel(holiday, k) && <span className="cc-day-from">{holidayFromLabel(holiday, k)}</span>}
                        </div>
                    );
                })}
            </div>
        </div></div>
    );
}
