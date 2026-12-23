import { useState } from "react";
import { Link } from "react-router";
import { toApiError } from "@/api/errors";
import { loadFailed } from "@/api/queryState";
import { P } from "@/app/permissions/codes";
import { usePermissions } from "@/app/permissions/usePermissions";
import Panel, { PageHead } from "@/shared/components/Data/Panel";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { toast } from "@/shared/components/Feedback/toast";
import { FieldError } from "@/shared/components/Forms/Field";
import { Segmented } from "@/shared/components/Forms/Filters";
import Modal from "@/shared/components/Overlays/Modal";
import { plural } from "@/shared/format/labels";
import {
    addDays, addMonths, companyToday, DAYS, fmtDate, fmtDayDateY, MONTHS_LONG, partsOf,
} from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import { cx } from "@/shared/utils/cx";
import { instantOf, minutesOfTime, whenText, type PlatformFilter } from "../posts/postRules";
import { useMovePost } from "../posts/postsApi";
import { useLinksExpire } from "../useLinksExpire";
import PlatformChips from "../PlatformChips";
import CalendarChip from "./CalendarChip";
import { useSocialCalendar, type CalendarPost } from "./calendarApi";
import { byDay, emptyWeeks, monthDays, weekDays, type CalendarView } from "./calendarRules";
import GridView from "./GridView";
import IdeasStrip from "./IdeasStrip";
import { useAskedWindow } from "../useAskedWindow";
import MoveWindow from "./MoveWindow";
import PlanStrip from "./PlanStrip";
import PlanWindow from "./PlanWindow";

/** Posts a day of the month lists before "+N more". */
const SHOWN = 3;

const VIEWS: { value: CalendarView; label: string }[] = [
    { value: "month", label: "Month" },
    { value: "week", label: "Week" },
    { value: "grid", label: "Grid" },
];

/**
 * The Social media area's home: the posts that go or went out, a month or a week at a time (any social media
 * permission), and the Instagram profile as it will look. The API says which day and time each post falls on. Whoever
 * may give a post another time drags it to a day, or uses its Move button.
 */
export default function CalendarPage() {
    const permissions = usePermissions();
    const today = companyToday();
    const [view, setView] = useState<CalendarView>("month");
    const [anchor, setAnchor] = useState(today);
    const [moving, setMoving] = useState<CalendarPost | null>(null);
    const [more, setMore] = useState<string | null>(null);
    const [dragging, setDragging] = useState<CalendarPost | null>(null);
    const [platform, setPlatform] = useState<PlatformFilter>("all");
    const [planning, setPlanning] = useState(false);
    const move = useMovePost();

    const month = anchor.slice(0, 7);
    const days = view === "week" ? weekDays(anchor) : monthDays(month);
    const query = useSocialCalendar(days[0], days[days.length - 1], view !== "grid");
    const data = query.data;
    const imageFailed = useLinksExpire(data?.linksExpireAt, query.refetch);
    const canManage = data?.canManage ?? permissions.has(P.SOCIAL_MANAGE);
    const publishes = data?.canPublish ?? permissions.has(P.SOCIAL_PUBLISH);
    // Proton plans with its own permission, and only someone who publishes may set it off: what it schedules still waits for approval
    const canPlan = permissions.has(P.SOCIAL_PUBLISH) && permissions.has(P.SOCIAL_MANAGE) && permissions.has(P.PROTON_USE);
    // ?plan=1 (from Proton) opens Plan with Proton, for whoever has its button
    const [askedPlan, clearPlan] = useAskedWindow("plan", canPlan);

    const items = (data?.items ?? []).filter((i) => platform === "all" || i.targets.some((t) => t.platform === platform));
    const posts = byDay(items);
    const holidays = new Map((data?.holidays ?? []).map((h) => [h.day, h.name]));
    const gaps = view === "month" && data ? emptyWeeks(days, month, today, items) : new Set<string>();
    const shown = view === "week" ? days : days.filter((d) => d.startsWith(month));
    const count = shown.reduce((sum, d) => sum + (posts.get(d)?.length ?? 0), 0);
    const p = partsOf(`${month}-01`);

    const step = (by: -1 | 1) => setAnchor(view === "week" ? addDays(anchor, 7 * by) : `${addMonths(month, by)}-01`);
    const title = view === "week" ? `${fmtDate(days[0])} to ${fmtDate(days[6])}, ${partsOf(days[6]).year}` : `${MONTHS_LONG[p.month]} ${p.year}`;
    const here = view === "week" ? days.includes(today) : month === today.slice(0, 7);

    /** A post dropped on a day keeps its time of day. */
    function drop(day: string) {
        const item = dragging;
        setDragging(null);
        if (!item || item.day === day) return;
        move.mutate({ id: item.id, scheduledAt: instantOf(day, minutesOfTime(item.time)), publishes }, {
            onSuccess: (post) => toast(publishes
                ? { text: "Post moved", sub: post.scheduledAt ? whenText(post.scheduledAt) : undefined, icon: "calendar" }
                : { text: "New time asked for", sub: "The post waits for approval at the new time.", icon: "clock" }),
        });
    }

    const chip = (item: CalendarPost) => (
        <CalendarChip key={item.id} item={item} onImageFailed={imageFailed}
            onMove={(it) => { setMore(null); setMoving(it); }} onDragStart={(it) => { move.reset(); setDragging(it); }} onDragEnd={() => setDragging(null)} />
    );

    const refused = move.error != null ? toApiError(move.error) : null;

    return (
        <div className="page">
            <PageHead title="Calendar" sub="What the company posts on Facebook and Instagram, and when."
                actions={(canPlan || canManage) && (
                    <>
                        {canPlan && <button type="button" className="btn" onClick={() => setPlanning(true)}><Icon name="calendar" />Plan with Proton</button>}
                        {canManage && <Link className="btn btn-primary" to="/social/posts/new"><Icon name="plus" />New post</Link>}
                    </>
                )} />
            {canPlan && <PlanStrip />}
            <IdeasStrip />
            <Panel title={view === "grid" ? "Instagram grid" : title}
                sub={view === "grid" ? undefined : query.isPending ? "…" : plural(count, "post")}
                tools={
                    <div className="row wrap" style={{ gap: 6 }}>
                        <Segmented value={view} options={VIEWS} aria-label="View" onChange={setView} />
                        {view !== "grid" && (
                            <>
                                <button type="button" className="btn btn-sm btn-quiet" aria-label={view === "week" ? "Previous week" : "Previous month"} onClick={() => step(-1)}><Icon name="chevronLeft" /></button>
                                <button type="button" className="btn btn-sm" disabled={here} onClick={() => setAnchor(today)}>Today</button>
                                <button type="button" className="btn btn-sm btn-quiet" aria-label={view === "week" ? "Next week" : "Next month"} onClick={() => step(1)}><Icon name="chevronRight" /></button>
                            </>
                        )}
                    </div>
                }>
                {view !== "grid" && <div className="filters"><PlatformChips value={platform} onChange={setPlatform} /></div>}
                {refused && (
                    <div className="scal-refused">
                        <FieldError message={refused.fieldErrors.scheduledAt ?? refused.message} />
                        <button type="button" className="btn btn-sm btn-quiet" onClick={() => move.reset()}>Dismiss</button>
                    </div>
                )}
                {view === "grid" ? <GridView />
                    : query.isPending ? <SkeletonLines lines={6} />
                        : loadFailed(query) ? <LoadError error={query.error} retry={() => query.refetch()} what="the calendar" />
                            : (
                                <div className={cx("mcal-grid scal", view === "week" && "scal-week")} role="group" aria-label={title}>
                                    {days.slice(0, 7).map((k) => <div key={k} className="mcal-wd">{DAYS[partsOf(k).weekday]}</div>)}
                                    {days.map((k) => {
                                        const list = posts.get(k) ?? [];
                                        const holiday = holidays.get(k);
                                        const limit = view === "week" ? list.length : SHOWN;
                                        const out = view === "month" && !k.startsWith(month);
                                        return (
                                            <div key={k} role="group" aria-label={holiday ? `${fmtDayDateY(k)}, ${holiday}` : fmtDayDateY(k)}
                                                className={cx("mcal-cell", out && "out", holiday && "holiday", k === today && "today", dragging && "droppable")}
                                                onDragOver={(e) => { if (dragging) e.preventDefault(); }} onDrop={(e) => { e.preventDefault(); drop(k); }}>
                                                <div className="mcal-day">
                                                    <span>
                                                        {list.length > 0
                                                            ? <button type="button" className="scal-daybtn" aria-label={`All posts on ${fmtDayDateY(k)}`} onClick={() => setMore(k)}>{partsOf(k).day}</button>
                                                            : partsOf(k).day}
                                                        {k === today && <span className="mcal-today"> Today</span>}
                                                    </span>
                                                    {canManage && k >= today && (
                                                        <Link className="scal-add" to={`/social/posts/new?day=${k}`} aria-label={`New post on ${fmtDayDateY(k)}`} title="New post"><Icon name="plus" /></Link>
                                                    )}
                                                </div>
                                                {gaps.has(k) && <span className="scal-empty" title="Nothing is scheduled or waiting for approval this week">Nothing planned</span>}
                                                {holiday && <span className="mcal-hol" title={`${holiday}: a company holiday`}>{holiday}</span>}
                                                {list.slice(0, limit).map(chip)}
                                                {list.length > limit && (
                                                    <button type="button" className="mcal-more" onClick={() => setMore(k)}>+{list.length - limit} more</button>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
            </Panel>
            {more && (
                <Modal title={fmtDayDateY(more)} sub={plural(posts.get(more)?.length ?? 0, "post")} onClose={() => setMore(null)}>
                    <div className="scal-day-list">{(posts.get(more) ?? []).map(chip)}</div>
                </Modal>
            )}
            {(planning || askedPlan) && <PlanWindow onClose={() => { setPlanning(false); clearPlan(); }} />}
            {moving && <MoveWindow item={moving} publishes={publishes} onClose={() => setMoving(null)} />}
        </div>
    );
}
