import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { P } from "@/app/permissions/codes";
import { usePermissions } from "@/app/permissions/usePermissions";
import { useCurrentUser } from "@/app/session/useSession";
import { canOpen } from "@/app/routing/routeTable";
import { Delta } from "@/shared/components/Charts/Bars";
import { Bar, ProjectTile } from "@/shared/components/Data/Bits";
import { StatusBadge } from "@/shared/components/Data/Pills";
import Empty from "@/shared/components/Feedback/Empty";
import LoadError from "@/shared/components/Feedback/LoadError";
import Skeleton, { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import Select from "@/shared/components/Forms/Select";
import { SearchInput } from "@/shared/components/Forms/Filters";
import { Avatars } from "@/shared/components/Identity/People";
import { tip } from "@/shared/components/Overlays/tip";
import { addDays, addMonths, DAYS, dayKey, daysBetween, fmtDate, fmtDayDate, fmtDur, fmtH, fmtMonthY, monthKey, partsOf, relTime, startOfWeek } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import type { IconName } from "@/shared/icons/icons";
import GreetingHead from "../../shared/projects/GreetingHead";
import { timeOffOn, useMyTimeOff } from "../../shared/timeOff/timeOffApi";
import { companyNow, workHoursOf } from "./day";
import { openLogWork } from "./logWorkStore";
import { HoursBar, MadeUpByModal, ShortDayOutcome } from "./MadeUp";
import { shortDaysSummary, shortDayWords } from "./shortDays";
import { useDomainSettings, useMyHours, useMyProjects, useMySchedule, useMyShortDays, useMyWorkSummary, type MyProject, type MyShortDay } from "./workApi";
import { clickable } from "@/shared/utils/clickable";
import { cx } from "@/shared/utils/cx";
import { loadFailed } from "@/api/queryState";
import Panel from "@/shared/components/Data/Panel";
import { MyRequirementRow } from "@/domains/shared/requirements/MyDeadlines";
import { useMyRequirements } from "@/domains/shared/requirements/requirementsApi";

/*
 * The parts of a Design person's own work (the prototype's P.EmpProjects): their week, today, overtime and hours,
 * and the projects they log against. Each is for someone who may see their own work (work_entry:view_own); logging
 * also needs work_entry:create. LogHoursPage puts them together; the Projects page lists the projects in a table.
 */

type LastWorked = "any" | "week" | "month" | "older" | "never";

const firstName = (name: string) => name.split(" ")[0];

/**
 * A Design employee's start page (Home): the greeting with Log work, what needs their attention (folded under one
 * Alert heading), their week and their open requirements. Overtime and their hours balance are on their profile.
 */
export function LogHoursPage() {
    const permissions = usePermissions();
    return (
        <div className="page">
            <GreetingHead sub={<MyActiveCount />} actions={permissions.has(P.WORK_ENTRY_CREATE) && <MyLogButtons />} />
            <MyWorkBand />
        </div>
    );
}

/** "12 active projects", for the greeting. */
export function MyActiveCount() {
    const projects = useMyProjects();
    return <>{projects.data ? `${projects.data.filter((p) => p.status === "active").length} active projects` : "…"}</>;
}

/** Log work, for the greeting. */
export function MyLogButtons() {
    return <button className="btn btn-primary btn-lg" onClick={() => openLogWork()}><Icon name="plus" />Log work</button>;
}

/** The alerts (folded under one heading), their week, their missing hours and their open requirements. */
export function MyWorkBand() {
    const permissions = usePermissions();
    const { today } = companyNow();
    const summary = useMyWorkSummary();
    return (
        <>
            <AlertGroup alerts={useAlerts()} />
            <WeekPanel summary={summary.data} error={loadFailed(summary) ? summary.error : null} retry={() => summary.refetch()} today={today} />
            <ShortDaysPanel today={today} />
            {permissions.has(P.REQUIREMENT_VIEW) && <MyRequirementsPanel />}
        </>
    );
}

/**
 * The working days of a month short of their required hours (this month first, back a month at a time), each with
 * what it asked for, what was logged and what became of the rest. A day overtime made up opens the work that did;
 * any other opens Log work on that day. Only for whoever keeps an hours balance.
 */
function ShortDaysPanel({ today }: { today: string }) {
    const permissions = usePermissions();
    const thisMonth = monthKey(today);
    const [month, setMonth] = useState(thisMonth);
    const [madeUp, setMadeUp] = useState<MyShortDay | null>(null);
    const query = useMyShortDays(month);
    const data = query.data;
    if (data && !data.applies) return null;
    const days = data?.days ?? [];
    const canLog = permissions.has(P.WORK_ENTRY_CREATE);
    const ongoing = month === thisMonth;

    return (
        <Panel className="mt short-days" title="Missing hours" spot="log_hours_short_days"
            sub={loadFailed(query) ? undefined : !data || query.isPlaceholderData ? "…" : days.length
                ? `${shortDaysSummary(data)}${ongoing ? " · up to yesterday" : ""}`
                : ongoing ? "Up to yesterday" : undefined}
            tools={
                <div className="row" style={{ gap: 2 }}>
                    <button className="icon-btn" aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))}><Icon name="chevronLeft" /></button>
                    <span className="short-days-month">{fmtMonthY(month)}</span>
                    <button className="icon-btn" aria-label="Next month" disabled={ongoing} onClick={() => setMonth(addMonths(month, 1))}><Icon name="chevronRight" /></button>
                </div>
            }
            bodyStyle={{ paddingTop: 4 }}>
            {loadFailed(query) ? <LoadError error={query.error} retry={() => query.refetch()} what="your missing hours" />
                : !data ? <SkeletonLines lines={3} />
                    : days.length === 0 ? (
                        <p className="muted short-days-none">{ongoing ? "No day short of its hours this month so far." : `Every working day of ${fmtMonthY(month)} had its hours.`}</p>
                    ) : days.map((d) => {
                        const open = d.madeUpBy.length > 0 ? () => setMadeUp(d) : canLog ? () => openLogWork({ date: d.date, fixedDay: true }) : undefined;
                        return (
                            <div key={d.date} className={cx("short-day", open && "click")} {...clickable(open, "button")}
                                aria-label={`${fmtDayDate(d.date)}: ${fmtDur(d.workedMinutes)} of ${fmtDur(d.expectedMinutes)} logged, ${shortDayWords(d)}${d.madeUpBy.length > 0 ? ". Open the work that made it up" : open ? ". Open its logs" : ""}`}>
                                <div className="short-day-date">
                                    <b>{DAYS[partsOf(d.date).weekday]}</b>
                                    <span className="muted">{fmtDate(d.date)}</span>
                                </div>
                                <div className="grow short-day-main" style={{ minWidth: 0 }}>
                                    <div className="short-day-text">
                                        {/* once the break counts, a day with work has its break counted with it */}
                                        {d.workedMinutes
                                            ? <>Logged <b className="mono">{fmtDur(d.workedMinutes)}</b>{d.breakMinutes > 0 && <> + {fmtDur(d.breakMinutes)} break</>} of {fmtDur(d.expectedMinutes)}</>
                                            : <>Nothing logged of {fmtDur(d.expectedMinutes)}</>}
                                    </div>
                                    <HoursBar day={d} />
                                </div>
                                <ShortDayOutcome day={d} />
                            </div>
                        );
                    })}
            {madeUp && <MadeUpByModal day={madeUp} canLog={canLog && madeUp.missingMinutes > 0} onClose={() => setMadeUp(null)} />}
        </Panel>
    );
}

/** The open requirements assigned to them, the ones due soonest first; each opens its project's Requirements. */
function MyRequirementsPanel() {
    const navigate = useNavigate();
    const query = useMyRequirements();
    const items = [...(query.data?.items ?? [])].sort((a, b) => (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999"));
    const overdue = query.data?.overdue ?? 0;
    return (
        <Panel className="mt" title="Your requirements" spot="log_hours_requirements"
            sub={query.data ? (items.length ? `${items.length} open${overdue ? ` · ${overdue} overdue` : ""}, the soonest due first` : undefined) : undefined}
            tools={items.length > 0 && <button className="btn btn-sm" onClick={() => navigate("/design/requirements")}>See all</button>}
            bodyStyle={{ paddingTop: 2 }}>
            {loadFailed(query) ? <LoadError error={query.error} retry={() => query.refetch()} what="your requirements" />
                : !query.data ? <SkeletonLines lines={3} />
                    : items.length ? items.map((r) => <MyRequirementRow key={r.id} requirement={r} />)
                        : (
                            <div className="home-no-reqs">
                                <span className="home-no-reqs-emoji" role="img" aria-label="Celebrating">🎉</span>
                                <div>You don't have any assigned requirements.</div>
                            </div>
                        )}
        </Panel>
    );
}

/** One alert; its key names that alert once (this month, that day, that time off), so a dismissed one stays gone. */
type Alert = { key: string; icon: IconName; text: ReactNode };

/**
 * What needs their attention: hours they owe (behind this month, or last month closed short, in hours only since
 * employees don't see their pay), nothing logged today once their working day is over, and their time off.
 */
function useAlerts(): Alert[] {
    const permissions = usePermissions();
    const { today, minute: nowMin } = companyNow();
    const summary = useMyWorkSummary().data;
    const schedule = useMySchedule(today);
    const settings = useDomainSettings("design").data;
    const hours = useMyHours().data;
    const requests = useMyTimeOff().data;
    const workHours = workHoursOf(schedule.data?.day);
    const alerts: Alert[] = [];

    const months = hours?.applies ? hours.months : [];
    const current = months.find((m) => m.inProgress);
    const last = months.find((m) => !m.inProgress);
    if (current?.status === "behind") {
        const asked = current.expectedMinutes - current.excusedMinutes;
        alerts.push({
            key: `behind:${current.month}`, icon: "clock",
            text: <><b>You're {fmtH(current.shortMinutes)} behind on your hours this month.</b> Up to yesterday your schedule asked for {fmtDur(asked)} and
                you've covered {fmtDur(asked - current.shortMinutes)} of it. Log any time you missed, or work overtime to make it up
                before {fmtMonthY(current.month).split(" ")[0]} ends.</>,
        });
    }
    if (last?.status === "short") {
        alerts.push({
            key: `short:${last.month}`, icon: "clock",
            text: <><b>{fmtMonthY(last.month)} closed {fmtH(last.shortMinutes)} short.</b> Unless it's excused, the month stays marked short.</>,
        });
    }
    // a day of time off asks for nothing, so no reminder to log it
    const offToday = timeOffOn(requests, today) != null;
    // only once their working day is over: a 9 to 5 hears it from 5 PM
    if (settings?.logReminder && workHours && !offToday && nowMin >= workHours.e && summary && !summary.todayMinutes && permissions.has(P.WORK_ENTRY_CREATE)) {
        alerts.push({
            key: `today:${today}`, icon: "bell",
            text: <><b>Nothing logged today yet.</b> Your working day is over: add what you worked on today, Log work takes a few seconds.</>,
        });
    }
    if (permissions.has(P.TIME_OFF_REQUEST)) {
        const approved = (requests ?? []).filter((r) => r.status === "approved" && r.lastDay >= today);
        const now = approved.find((r) => r.firstDay <= today);
        const next = approved.filter((r) => r.firstDay > today).sort((a, b) => a.firstDay.localeCompare(b.firstDay))[0];
        if (now) alerts.push({ key: `off:${now.id}`, icon: "sun", text: <><b>You're off until {fmtDate(now.lastDay)}.</b> Hours you log on your time off wait for a super admin's approval.</> });
        else if (next) alerts.push({ key: `next-off:${next.id}`, icon: "sun", text: <><b>Time off from {fmtDate(next.firstDay)} to {fmtDate(next.lastDay)}.</b> It is approved.</> });
    }
    return alerts;
}

/** The alerts they dismissed, for this person on this device, so each shows once. */
function useDismissedAlerts(): [Set<string>, (key: string) => void] {
    const storageKey = `idi.dismissedAlerts.${useCurrentUser().id}`;
    const [dismissed, setDismissed] = useState(() => {
        try { return new Set<string>(JSON.parse(localStorage.getItem(storageKey) ?? "[]")); } catch { return new Set<string>(); }
    });
    const dismiss = (key: string) => setDismissed((was) => {
        const next = new Set(was).add(key);
        // the newest 200 are plenty: old months and days never come back
        try { localStorage.setItem(storageKey, JSON.stringify([...next].slice(-200))); } catch { /* storage full or off: gone for this visit only */ }
        return next;
    });
    return [dismissed, dismiss];
}

/** The alerts together at the top, folded under one "Alert" heading until it is opened; each can be swiped away. */
function AlertGroup({ alerts }: { alerts: Alert[] }) {
    const [open, setOpen] = useState(false);
    const [dismissed, dismiss] = useDismissedAlerts();
    const shown = alerts.filter((a) => !dismissed.has(a.key));
    if (!shown.length) return null;
    return (
        <div className="banner attn alert-group" role="region" aria-label="Alert">
            <button type="button" className="alert-group-head" aria-expanded={open} onClick={() => setOpen(!open)}
                aria-label={`Alert: ${shown.length === 1 ? "1 thing needs" : `${shown.length} things need`} your attention`}>
                <Icon name="alert" /><b>Alert</b><span className="alert-group-count" aria-hidden="true">{shown.length}</span>
                <span className="grow" /><Icon name={open ? "chevronUp" : "chevronDown"} />
            </button>
            {open && shown.map((a) => <AlertItem key={a.key} alert={a} onDismiss={() => dismiss(a.key)} />)}
        </div>
    );
}

/** One alert: swiped left or right past a third of its width (or its ✕) it slides out and is gone for good. */
function AlertItem({ alert: a, onDismiss }: { alert: Alert; onDismiss: () => void }) {
    const start = useRef<{ x: number; id: number } | null>(null);
    const [dx, setDx] = useState(0);
    const [leaving, setLeaving] = useState<0 | 1 | -1>(0);
    const leave = (side: 1 | -1) => { setLeaving(side); window.setTimeout(onDismiss, 180); };
    const down = (e: PointerEvent<HTMLDivElement>) => {
        if ((e.target as HTMLElement).closest("button")) return;
        start.current = { x: e.clientX, id: e.pointerId };
        e.currentTarget.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent<HTMLDivElement>) => { if (start.current?.id === e.pointerId) setDx(e.clientX - start.current.x); };
    const up = (e: PointerEvent<HTMLDivElement>) => {
        if (start.current?.id !== e.pointerId) return;
        start.current = null;
        if (Math.abs(dx) > e.currentTarget.offsetWidth / 3) leave(dx > 0 ? 1 : -1);
        else setDx(0);
    };
    const x = leaving ? `${leaving * 110}%` : `${dx}px`;
    return (
        <div className={cx("alert-group-item", (dx !== 0 || leaving !== 0) && "swiping", leaving !== 0 && "leaving")}
            style={{ transform: `translateX(${x})`, opacity: leaving ? 0 : 1 - Math.min(0.6, Math.abs(dx) / 400) }}
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { start.current = null; setDx(0); }}>
            <Icon name={a.icon} /><div className="grow">{a.text}</div>
            <button type="button" className="alert-dismiss" aria-label="Dismiss this alert" title="Dismiss (or swipe it away)" onClick={() => leave(1)}>
                <Icon name="x" />
            </button>
        </div>
    );
}

/** The projects they log against: active ones first, most recently worked on, then the paused ones. */
export function MyProjectCards() {
    const permissions = usePermissions();
    const { today } = companyNow();
    const projects = useMyProjects();
    const canLog = permissions.has(P.WORK_ENTRY_CREATE);
    const [fq, setFq] = useState("");
    const [fClient, setFClient] = useState("");
    const [fLast, setFLast] = useState<LastWorked>("any");

    const all = projects.data ?? [];
    const allActive = all.filter((p) => p.status === "active");
    const allHeld = all.filter((p) => p.status === "hold");
    const filtering = !!(fq.trim() || fClient || fLast !== "any");
    const weekStart = startOfWeek(today), monthStart = `${monthKey(today)}-01`, monthAgo = addDays(today, -30);
    function keep(p: MyProject) {
        const q = fq.trim().toLowerCase();
        if (q && ![p.title, p.code, p.clientName ?? ""].some((text) => text.toLowerCase().includes(q))) return false;
        if (fClient === "internal" ? !!p.clientName : fClient && p.clientName !== fClient) return false;
        const last = p.myLastStartedAt ? dayKey(p.myLastStartedAt) : null;
        if (fLast === "week" && !(last && last >= weekStart)) return false;
        if (fLast === "month" && !(last && last >= monthStart)) return false;
        if (fLast === "older" && !(last && last < monthAgo)) return false;
        if (fLast === "never" && last) return false;
        return true;
    }
    // the API lists what they worked on most recently first, then the rest newest first
    const active = allActive.filter(keep);
    const held = allHeld.filter(keep);
    const clientNames = [...new Set([...allActive, ...allHeld].map((p) => p.clientName).filter((n): n is string => !!n))];
    const hasInternal = [...allActive, ...allHeld].some((p) => !p.clientName);
    const clear = () => { setFq(""); setFClient(""); setFLast("any"); };

    return (
        <>
            <div className="row wrap" style={{ gap: 10, margin: "22px 0 10px", alignItems: "baseline" }}>
                <h2 className="page-title" style={{ fontSize: 15 }}>Active projects</h2>
                <span className="muted" style={{ fontSize: 12 }}>most recently worked on first</span>
            </div>
            <div className="filters">
                <SearchInput width={230} value={fq} onChange={setFq} placeholder="Search projects, codes or clients" />
                <Select className="select sm" style={{ width: 190 }} aria-label="Client" value={fClient} onChange={setFClient} options={[
                    { value: "", label: "All clients" },
                    ...clientNames.map((n) => ({ value: n, label: n })),
                    ...(hasInternal ? [{ value: "internal", label: "Internal (no client)" }] : []),
                ]} />
                <Select className="select sm" style={{ width: 190 }} aria-label="Last worked" value={fLast} onChange={setFLast} options={[
                    { value: "any", label: "Last worked: any time" },
                    { value: "week", label: "Worked on this week" },
                    { value: "month", label: "Worked on this month" },
                    { value: "older", label: "Not in over a month" },
                    { value: "never", label: "Never worked on" },
                ]} />
                {filtering && <button className="btn btn-sm btn-quiet" onClick={clear}><Icon name="x" />Clear</button>}
                {filtering && <span className="muted" style={{ fontSize: 12 }}>{active.length + held.length} of {allActive.length + allHeld.length} projects</span>}
            </div>

            {loadFailed(projects) ? <div className="panel"><div className="panel-body"><LoadError error={projects.error} retry={() => projects.refetch()} what="your projects" /></div></div>
                : !projects.data ? (
                    <div className="grid g-3">{[0, 1, 2].map((i) => <div key={i} className="pcard"><SkeletonLines lines={5} /></div>)}</div>
                ) : (
                    <>
                        <div className="grid g-3">{active.map((p) => <ProjectCard key={p.id} project={p} today={today} canLog={canLog} />)}</div>
                        {active.length === 0 && (
                            <div className="panel">
                                {filtering
                                    ? <Empty art="search" title="No active projects match" text="Try another search or clear the filters." action={<button className="btn" onClick={clear}>Clear filters</button>} />
                                    : <Empty art="projects" title="No active projects" text="When a project is created it appears here and you can start logging work against it." />}
                            </div>
                        )}
                        {held.length > 0 && (
                            <div>
                                <h2 className="page-title" style={{ fontSize: 15, margin: "22px 0 4px" }}>Paused</h2>
                                <p className="page-sub" style={{ marginBottom: 10 }}>Still visible so you know where they stand - but no new work can be logged.</p>
                                <div className="grid g-3">{held.map((p) => <ProjectCard key={p.id} project={p} today={today} canLog={canLog} paused />)}</div>
                            </div>
                        )}
                    </>
                )}
        </>
    );
}

type Summary = ReturnType<typeof useMyWorkSummary>["data"];

/** "Your week so far": the total, against last week, and a bar a day; a click on a day opens its logs. */
function WeekPanel({ summary: s, error, retry, today }: { summary: Summary; error: unknown; retry: () => void; today: string }) {
    const navigate = useNavigate();
    const permissions = usePermissions();
    const canLog = permissions.has(P.WORK_ENTRY_CREATE);
    const maxDay = Math.max(60, ...(s?.week ?? []).map((d) => d.minutes));
    return (
        <div className="panel">
            <div className="panel-body">
                {error ? <LoadError error={error} retry={retry} what="your week" /> : (
                    <div className="row wrap" style={{ gap: 22, alignItems: "flex-end" }}>
                        <div>
                            <div className="u">Your week so far</div>
                            {s ? <div className="hero-val" style={{ fontSize: 34 }}>{fmtH(s.thisWeekMinutes)}</div> : <Skeleton width={110} height={34} style={{ margin: "6px 0" }} />}
                            {s && <Delta value={s.thisWeekMinutes} prev={s.lastWeekMinutes} label="vs last week" />}
                        </div>
                        <div className="grow" style={{ minWidth: 260 }}>
                            {/* tall enough for the highest bar, its hours above it and the day below, clear of the panel's edge */}
                            {/* each day's hours are in a tooltip for the mouse, and in the day's name for keyboards and screen readers */}
                            <div role="list" aria-label="Hours logged each day this week" style={{ display: "flex", gap: 6, alignItems: "flex-end", height: 112, paddingTop: 8 }}>
                                {(s?.week ?? []).map((d) => {
                                    const isToday = d.day === today, future = d.day > today;
                                    const h = d.minutes ? Math.max(4, (d.minutes / maxDay) * 64) : 2;
                                    const said = d.minutes ? `${fmtDur(d.minutes)} logged` : future ? "still to come" : "nothing logged";
                                    // a past day or today opens Log work on it, its logs there to edit
                                    const open = canLog && !future ? () => { tip.hide(); openLogWork({ date: d.day, fixedDay: true }); } : undefined;
                                    return (
                                        <div key={d.day} className="grow" role="listitem">
                                            <div className={cx("week-day", open && "click")} style={{ textAlign: "center" }} {...clickable(open, "button")}
                                                aria-label={`${fmtDayDate(d.day)}${isToday ? " (today)" : ""}: ${said}${open ? ". Open its logs" : ""}`}
                                                onMouseMove={(e) => tip.show(e, [{ big: fmtDayDate(d.day) }, { k: "Logged", v: d.minutes ? fmtDur(d.minutes) : "nothing yet" }, open ? "Click to see or edit its logs" : null])}
                                                onMouseLeave={tip.hide}>
                                            <div className="mono" style={{ fontSize: 11.5, fontWeight: 600, color: "var(--ink-2)", marginBottom: 4 }}>{d.minutes ? (d.minutes / 60).toFixed(1) : ""}</div>
                                            <div style={{
                                                height: h, borderRadius: "3px 3px 0 0",
                                                // a day with work in the colour of the project with the most of it
                                                background: future || !d.minutes ? "var(--surface-3)" : d.tint ?? (isToday ? "var(--accent)" : "var(--chart)"),
                                            }} />
                                            <div style={{ fontSize: "11px", marginTop: 4, color: isToday ? "var(--accent-ink)" : "var(--ink-3)", fontWeight: isToday ? 700 : 400 }}>
                                                {DAYS[partsOf(d.day).weekday]}
                                            </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                        <div style={{ textAlign: "right" }}>
                            <div className="u">Logged today</div>
                            <div className="mono" style={{ fontSize: 18, fontWeight: 650 }}>{s ? fmtH(s.todayMinutes) : "…"}</div>
                            {canOpen(permissions, "design", "my-work") && <button className="btn btn-sm mt-s" onClick={() => navigate("/design/my-work")}>Open My work</button>}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

/** One project the person logs against. */
function ProjectCard({ project: p, today, canLog, paused }: { project: MyProject; today: string; canLog: boolean; paused?: boolean }) {
    const navigate = useNavigate();
    const isNew = daysBetween(dayKey(p.createdAt), today) < 2;
    const last = p.lastActivity;
    return (
        <div className="pcard" {...clickable(() => navigate(`/design/projects/${p.id}`), "link")}>
            <div className="row start" style={{ gap: 11 }}>
                <ProjectTile icon={p.icon} tint={p.tint} size="lg" />
                <div className="grow" style={{ minWidth: 0 }}>
                    <div className="row" style={{ gap: 7, flexWrap: "wrap" }}>
                        <span className="pcard-title trunc">{p.title}</span>
                        {isNew && <span className="badge badge-new">New</span>}
                        <span className="muted mono" style={{ fontSize: 11 }}>{p.code}</span>
                    </div>
                    {(p.clientName || p.location) && <div className="muted trunc" style={{ fontSize: "11.5px", marginTop: 2 }}>{[p.clientName && `for ${p.clientName}`, p.location].filter(Boolean).join(" · ")}</div>}
                    <div className="muted clamp2" style={{ fontSize: "11.5px", marginTop: 2 }}>{p.description}</div>
                </div>
                <StatusBadge status={p.status} />
            </div>
            <div>
                <div className="spread" style={{ marginBottom: 4 }}>
                    <span className="u">Project progress</span>
                    <span className="muted" style={{ fontSize: "11.5px" }}>Started {fmtDate(p.startDate)}</span>
                </div>
                <Bar value={p.progressPct} tone={paused ? "warn" : ""} />
            </div>
            <div className="pcard-mine">
                <div className="grow">
                    <div className="u">Your hours</div>
                    <div className="mono" style={{ fontWeight: 650, fontSize: 14 }}>{p.myMinutes ? fmtH(p.myMinutes) : "-"}</div>
                    <div className="muted" style={{ fontSize: 11 }}>{p.myLastStartedAt ? `you last worked here ${relTime(p.myLastStartedAt)}` : "you haven't logged here yet"}</div>
                </div>
                <div style={{ textAlign: "right" }}>
                    <div className="u">Team</div>
                    <Avatars people={p.contributors} max={4} link />
                </div>
            </div>
            <div className="spread">
                <span className="muted trunc" style={{ fontSize: "11.5px" }}>
                    {last ? `${firstName(last.personName)} logged work · ${relTime(last.startedAt)}` : "No work logged yet"}
                </span>
                {!p.acceptsWork
                    ? <span className="badge badge-hold"><Icon name="lock" />Logging paused</span>
                    : canLog && (
                        <button className="btn btn-sm btn-primary" onClick={(e) => { e.stopPropagation(); openLogWork({ projectId: p.id }); }}>
                            <Icon name="plus" />Log work
                        </button>
                    )}
            </div>
        </div>
    );
}
