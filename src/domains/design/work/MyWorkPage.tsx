import { useState } from "react";
import { useSearchParams } from "react-router";
import { P } from "@/app/permissions/codes";
import { usePermissions } from "@/app/permissions/usePermissions";
import { Delta } from "@/shared/components/Charts/Bars";
import { CalendarHeat } from "@/shared/components/Charts/Heat";
import { KpiStrip } from "@/shared/components/Data/Kpi";
import { PageHead } from "@/shared/components/Data/Panel";
import Empty from "@/shared/components/Feedback/Empty";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import Select from "@/shared/components/Forms/Select";
import { SearchInput, Segmented } from "@/shared/components/Forms/Filters";
import { tip } from "@/shared/components/Overlays/tip";
import useDebounce from "@/shared/hooks/useDebounce";
import { quarterLabel, quarterOf, quarterStart } from "@/shared/format/periods";
import { addDays, DAYS, dayKey, fmtDate, fmtDateY, fmtDur, fmtDurShort, fmtH, fmtNumber, fmtRange, fmtTime, formatSettings, minutesOfDay, monthKey, partsOf, startOfWeek } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import { spotProps } from "@/shared/utils/protonSpot";
import { companyNow } from "./day";
import DayLogCard from "./DayLogCard";
import { useDeleteWithUndo } from "./useDeleteWithUndo";
import { openLogWork } from "./logWorkStore";
import { MadeUpDayCard } from "./MadeUp";
import ReopenedMonthsBanner from "./ReopenedMonthsBanner";
import { useMyEntries, useMyProjects, useMyShortDaysIn, useMyWorkSummary, type WorkEntry } from "./workApi";
import { loadFailed } from "@/api/queryState";

/** How many days with work the list shows. */
const DAYS_SHOWN = 20;

type Period = "week" | "month" | "quarter" | "all";

/** Everything a Design employee has logged, and how it adds up (the prototype's DesignMyWork). */
export default function MyWorkPage() {
    const permissions = usePermissions();
    const [params] = useSearchParams();
    const { today } = companyNow();
    const q = quarterOf(today);
    const linkedProject = params.get("project");
    const [projectId, setProjectId] = useState(linkedProject ?? "all");
    // Proton may open the page on another project's work while it is already open
    const [followedProject, setFollowedProject] = useState(linkedProject);
    if (linkedProject !== followedProject) {
        setFollowedProject(linkedProject);
        setProjectId(linkedProject ?? "all");
    }
    const [period, setPeriod] = useState<Period>("quarter");
    const [search, setSearch] = useState("");
    const [view, setView] = useState<"list" | "week">("list");
    const [weekAnchor, setWeekAnchor] = useState(startOfWeek(today));
    const text = useDebounce({ value: search.trim(), debounceTimeMs: 250 });
    const canLog = permissions.has(P.WORK_ENTRY_CREATE);
    const del = useDeleteWithUndo();

    const ranges: Record<Period, { label: string; from?: string }> = {
        week: { label: "This week", from: startOfWeek(today) },
        month: { label: "This month", from: `${monthKey(today)}-01` },
        quarter: { label: quarterLabel(q.year, q.quarter), from: quarterStart(q.year, q.quarter) },
        all: { label: "All time" },
    };
    const range = ranges[period];
    const filter = { from: range.from, to: today, projectId: projectId === "all" ? undefined : +projectId, search: text || undefined };
    // the totals are all-time
    const all = useMyWorkSummary();
    const entries = useMyEntries({ ...filter, page: 1, pageSize: 100 });
    const active = useMyProjects().data?.filter((p) => p.status === "active").length;
    const s = all.data;

    const groups = groupByDay(entries.data?.items ?? []);
    const shown = groups.slice(0, DAYS_SHOWN);
    const oldest = shown.at(-1)?.key;
    // a project or a search shows part of a day, so its missing hours are left out
    const wholeDays = view === "list" && projectId === "all" && !text;
    // overtime makes up its own month only, so the months of the days shown hold every made-up day
    const shortDays = useMyShortDaysIn(wholeDays ? [...new Set([today, ...shown.map((g) => g.key)].map(monthKey))] : []);
    // days with nothing logged get a card when overtime made them up, back to the oldest day shown
    const cut = groups.length > DAYS_SHOWN || (entries.data?.totalCount ?? 0) > (entries.data?.items.length ?? 0);
    const since = (cut ? oldest : range.from ?? oldest) ?? today;
    const logged = new Set(groups.map((g) => g.key));
    const empty = entries.data ? [...shortDays.values()].filter((d) => d.madeUpMinutes > 0 && d.date >= since && !logged.has(d.date)) : [];
    const cards = [...shown.map((g) => ({ key: g.key, items: g.items })), ...empty.map((d) => ({ key: d.date, items: null }))]
        .sort((a, b) => b.key.localeCompare(a.key));
    const daily = new Map((s?.daily ?? []).map((d) => [d.day, d]));
    const halfYearAgo = addDays(today, -180);
    const activeDays = (s?.daily ?? []).filter((d) => d.day > halfYearAgo && d.minutes > 0).length;

    return (
        <div className="page">
            <PageHead title="My work" sub="Everything you have logged, and how it adds up."
                actions={canLog && <button className="btn btn-primary" onClick={() => openLogWork()}><Icon name="plus" />Log work</button>} />
            {canLog && <ReopenedMonthsBanner />}

            {loadFailed(all) ? <div className="panel"><div className="panel-body"><LoadError error={all.error} retry={() => all.refetch()} what="your totals" /></div></div> : (
                <KpiStrip spot="my_work_figures" loading={!s} items={[
                    { key: "week", label: "This week", value: fmtH(s?.thisWeekMinutes ?? 0), sub: <span>{fmtDate(startOfWeek(today))} – {fmtDate(today)}</span> },
                    { key: "month", label: "This month", value: fmtH(s?.thisMonthMinutes ?? 0) },
                    {
                        key: "quarter", label: ranges.quarter.label, value: fmtH(s?.thisQuarterMinutes ?? 0),
                        delta: s && <Delta value={s.thisQuarterMinutes} prev={s.lastQuarterSameSpanMinutes} label="vs last quarter" />,
                    },
                    {
                        key: "overtime", label: "Overtime", value: <span className={s?.totalOvertimeMinutes ? "ot-text" : undefined}>{fmtH(s?.totalOvertimeMinutes ?? 0)}</span>,
                        sub: <span>all time{s?.overtime && s.overtime.allTime.madeUpMinutes > 0 && <> · <span className="made-text">{fmtH(s.overtime.allTime.madeUpMinutes)} made up</span></>}</span>,
                    },
                    { key: "entries", label: "Work entries", value: fmtNumber(s?.entryCount ?? 0), sub: <span>avg {s?.entryCount ? fmtDur(s.totalMinutes / s.entryCount) : "-"}</span> },
                    { key: "projects", label: "Projects", value: s?.projectCount ?? 0, sub: <span>{active ?? 0} active right now</span> },
                ]} />
            )}

            <div className="panel mt" {...spotProps("my_work_activity")}>
                <div className="panel-head">
                    <div><div className="panel-title">Your activity</div><div className="panel-sub">Every day you logged work over the last six months{canLog ? ". Click a day to see or add its logs" : ""}.</div></div>
                </div>
                <div className="panel-body">
                    {/* larger days, centered in the panel, each opening Log work on its day; on a narrow screen it scrolls sideways */}
                    {!s ? <SkeletonLines lines={4} /> : (
                        <div style={{ width: "max-content", maxWidth: "100%", margin: "0 auto" }}>
                            <CalendarHeat weeks={27} cell={24} value={(k) => daily.get(k)?.minutes ?? 0} color={(k) => daily.get(k)?.tint}
                                note={`${activeDays} active days in the last six months`}
                                onClick={canLog ? (day) => openLogWork({ date: day, fixedDay: true }) : undefined} />
                        </div>
                    )}
                </div>
            </div>

            <div className="filters mt">
                <Segmented value={period} onChange={setPeriod} aria-label="Period"
                    options={(Object.keys(ranges) as Period[]).map((k) => ({ value: k, label: ranges[k].label }))} />
                <Select className="select sm" style={{ width: 195 }} aria-label="Project" value={projectId} onChange={setProjectId} options={[
                    { value: "all", label: "All projects" },
                    ...(s?.byProject ?? []).map((p) => ({ value: String(p.projectId), label: p.title })),
                ]} />
                <SearchInput width={210} value={search} onChange={setSearch} placeholder="Search your work" />
                <div className="grow" />
                <Segmented value={view} onChange={setView} aria-label="View" options={[{ value: "list", label: "List" }, { value: "week", label: "Week" }]} />
            </div>

            {view === "list" ? (
                // each day in a container of its own
                <div className="work-days" {...spotProps("my_work_entries")}>
                    {loadFailed(entries) ? <div className="panel"><div className="panel-body"><LoadError error={entries.error} retry={() => entries.refetch()} what="your entries" /></div></div>
                        : !entries.data ? <div className="panel"><div className="panel-body"><SkeletonLines lines={6} /></div></div>
                            : cards.map(({ key, items }) => {
                                const short = shortDays.get(key);
                                if (items) return <DayLogCard key={key} day={key} entries={items} short={short} canLog={canLog} onDelete={del} />;
                                return short && <MadeUpDayCard key={key} day={short} />;
                            })}
                    {entries.data && cards.length === 0 && (
                        <div className="panel">
                            <Empty art="time" title="Nothing logged in this range" text="Change the filters above, or log the work you did."
                                action={canLog && <button className="btn btn-primary" onClick={() => openLogWork()}>Log work</button>} />
                        </div>
                    )}
                    {groups.length > DAYS_SHOWN && <p className="muted" style={{ fontSize: 12, textAlign: "center" }}>Showing the {DAYS_SHOWN} most recent days · {entries.data?.totalCount} entries in range</p>}
                </div>
            ) : <WeekCalendar anchor={weekAnchor} setAnchor={setWeekAnchor} today={today} />}
        </div>
    );
}

type DayGroup = { key: string; items: WorkEntry[]; minutes: number };

/** Entries (newest first) grouped by the day they started. */
function groupByDay(entries: WorkEntry[]): DayGroup[] {
    const groups: DayGroup[] = [];
    for (const e of entries) {
        const k = dayKey(e.startedAt);
        let g = groups[groups.length - 1];
        if (!g || g.key !== k) groups.push((g = { key: k, items: [], minutes: 0 }));
        g.items.push(e);
        g.minutes += e.minutes;
    }
    return groups;
}

const DAY_START = 7, DAY_END = 21, ROW = 34;

/** One person's week, blocks where the work happened (the prototype's WeekCalendar). */
function WeekCalendar({ anchor, setAnchor, today }: { anchor: string; setAnchor: (k: string) => void; today: string }) {
    const ws = startOfWeek(anchor);
    const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
    const list = useMyEntries({ from: ws, to: addDays(ws, 6), page: 1, pageSize: 100 });
    const entries = list.data?.items ?? [];
    const total = entries.reduce((sum, e) => sum + e.minutes, 0);
    const height = (DAY_END - DAY_START) * ROW;
    const hours = Array.from({ length: DAY_END - DAY_START + 1 }, (_, i) => DAY_START + i);
    const { minute: nowMin } = companyNow();
    const use24 = formatSettings().use24HourTime;

    return (
        <div className="panel">
            <div className="panel-head">
                <div><div className="panel-title">Week of {fmtDateY(ws)}</div>
                    <div className="panel-sub">{fmtDur(total)} logged · blocks sit where the work actually happened.</div></div>
                <div className="panel-tools">
                    <button className="icon-btn" onClick={() => setAnchor(addDays(ws, -7))} aria-label="Previous week"><Icon name="chevronLeft" /></button>
                    <button className="btn btn-sm" onClick={() => setAnchor(startOfWeek(today))}>This week</button>
                    <button className="icon-btn" onClick={() => setAnchor(addDays(ws, 7))} aria-label="Next week"><Icon name="chevronRight" /></button>
                </div>
            </div>
            <div className="panel-body" style={{ overflowX: "auto" }}>
                {loadFailed(list) ? <LoadError error={list.error} retry={() => list.refetch()} what="the week" /> : (
                    <div style={{ minWidth: 660 }}>
                        <div style={{ display: "flex", marginLeft: 46 }}>
                            {days.map((d) => {
                                const mins = entries.filter((e) => dayKey(e.startedAt) === d).reduce((sum, e) => sum + e.minutes, 0);
                                const p = partsOf(d);
                                return (
                                    <div key={d} className="grow" style={{ padding: "0 4px 6px", textAlign: "center" }}>
                                        <div style={{ fontSize: 11, color: d === today ? "var(--now)" : "var(--ink-3)", fontWeight: d === today ? 700 : 500 }}>{DAYS[p.weekday]} {p.day}</div>
                                        <div className="mono" style={{ fontSize: 11, color: "var(--ink-2)" }}>{mins ? fmtDurShort(mins) : "-"}</div>
                                    </div>
                                );
                            })}
                        </div>
                        <div style={{ display: "flex", position: "relative" }}>
                            <div style={{ width: 46, flex: "none", position: "relative", height }}>
                                {hours.map((h, i) => (
                                    <div key={h} className="mono" style={{ position: "absolute", top: i * ROW - 6, right: 8, fontSize: "9.5px", color: "var(--ink-3)" }}>
                                        {use24 ? `${String(h).padStart(2, "0")}:00` : `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? "am" : "pm"}`}
                                    </div>
                                ))}
                            </div>
                            <div className="grow" style={{ position: "relative", height, borderTop: "1px solid var(--line)" }}>
                                {hours.map((h, i) => <div key={h} style={{ position: "absolute", top: i * ROW, left: 0, right: 0, height: 1, background: "var(--grid)" }} />)}
                                <div style={{ display: "flex", height: "100%" }}>
                                    {days.map((d, di) => {
                                        const weekday = partsOf(d).weekday;
                                        return (
                                            <div key={d} className="grow" style={{ position: "relative", borderLeft: di ? "1px solid var(--line)" : 0, background: weekday === 0 || weekday === 6 ? "var(--surface-2)" : "transparent" }}>
                                                {entries.filter((e) => dayKey(e.startedAt) === d).map((e) => {
                                                    const tint = e.project.tint ?? "var(--accent)";
                                                    const top = (minutesOfDay(e.startedAt) / 60 - DAY_START) * ROW;
                                                    return (
                                                        <div key={e.id} style={{
                                                            position: "absolute", top: Math.max(0, top), left: 3, right: 3, height: Math.max(16, (e.minutes / 60) * ROW),
                                                            background: `color-mix(in srgb, ${tint} 13%, transparent)`, borderLeft: `2.5px solid ${tint}`, borderRadius: 4, padding: "3px 5px", overflow: "hidden", cursor: "default",
                                                        }}
                                                            onMouseMove={(ev) => tip.show(ev, [{ big: e.project.title }, { k: "Time", v: fmtRange(e.startedAt, e.endedAt) }, { k: "Duration", v: fmtDur(e.minutes) }, e.description])}
                                                            onMouseLeave={tip.hide}>
                                                            <div className="mono" style={{ fontSize: "9.5px", color: "var(--ink-2)" }}>{fmtTime(e.startedAt)} · {fmtDurShort(e.minutes)}</div>
                                                            <div style={{ fontSize: "10.5px", lineHeight: 1.25, color: "var(--ink)" }} className="clamp2">{e.description}</div>
                                                        </div>
                                                    );
                                                })}
                                                {d === today && (
                                                    <div style={{ position: "absolute", left: 0, right: 0, height: "1.5px", background: "var(--now)", top: (nowMin / 60 - DAY_START) * ROW }} />
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
