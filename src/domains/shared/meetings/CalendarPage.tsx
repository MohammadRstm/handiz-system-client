import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { loadFailed } from "@/api/queryState";
import { P } from "@/app/permissions/codes";
import type { Domain } from "@/app/permissions/permissions";
import { usePermissions } from "@/app/permissions/usePermissions";
import { useDomain } from "@/app/routing/domainContext";
import { canOpen } from "@/app/routing/routeTable";
import { ProjectTile } from "@/shared/components/Data/Bits";
import Panel, { PageHead } from "@/shared/components/Data/Panel";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { PersonName } from "@/shared/components/Identity/People";
import Modal from "@/shared/components/Overlays/Modal";
import { DOMAIN_LABEL } from "@/shared/format/labels";
import {
    addDays, addMonths, companyToday, DAYS, daysBetween, dayKey, fmtDayDateY, fmtDur, fmtRange, fmtTime, MONTHS_LONG, partsOf, startOfWeek,
} from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import { clickable } from "@/shared/utils/clickable";
import { cx } from "@/shared/utils/cx";
import { linkedMonth } from "../holidays/holidayCalendar";
import { holidayDays, holidayFromLabel, useHolidays } from "../holidays/holidaysApi";
import { CalendarFollowUpChip, CalendarFollowUpDetails } from "../proton/CalendarFollowUp";
import { calendarFollowUps, followUpKey, type CalendarFollowUp } from "../proton/calendarFollowUps";
import { useProtonCalendar } from "../proton/protonApi";
import MeetingNotes from "./MeetingNotes";
import { MeetingModal, MeetingNames } from "./Meetings";
import { meetingTitle, useCanChangeMeeting, useMeetings, type Meeting } from "./meetingsApi";

/** Meetings and follow-ups a day cell lists before "+N more". */
const SHOWN = 3;

/** What a day lists, by time: a meeting, or one of Proton's follow-ups. */
type DayItem = { at: string; meeting: Meeting; followUp?: never } | { at: string; followUp: CalendarFollowUp; meeting?: never };

/** "2 meetings and 1 follow-up", or just the meetings when there are no follow-ups. */
function countWords(meetings: number, followUps: number): string {
    const words = `${meetings} meeting${meetings === 1 ? "" : "s"}`;
    return followUps ? `${words} and ${followUps} follow-up${followUps === 1 ? "" : "s"}` : words;
}

/**
 * The meetings the person may see, a month at a time: each day lists its meetings (time, topic, and the project or
 * "General"), today is marked, and a meeting opens its details. Company holidays are named on their days. With
 * Proton, its follow-ups are on their days too, by time among the meetings: what it keeps track of for the person and
 * the changes they confirmed for later, greyed once over. Everyone's page in their businesses (admins' and super
 * admins' since 16 December 2026); the Meetings page keeps the list. A link may name the month (`month=2027-05`).
 */
export function CalendarPage() {
    const domain = useDomain();
    const permissions = usePermissions();
    const today = companyToday();
    const [params, setParams] = useSearchParams();
    const linked = params.get("month");
    const [month, setMonth] = useState(linkedMonth(linked) ?? today.slice(0, 7));
    // Proton may open the page on another month while it is already open
    const [followedLink, setFollowedLink] = useState(linked);
    if (linked !== followedLink) {
        setFollowedLink(linked);
        const asked = linkedMonth(linked);
        if (asked) setMonth(asked);
    }
    const [open, setOpen] = useState<Meeting | null>(null);
    // ?meeting={id} opens that meeting's details, on its own month (Proton opens it)
    const askedMeeting = Number(params.get("meeting")) || null;
    const everyMeeting = useMeetings({ domain }, askedMeeting != null);
    const linkedMeeting = askedMeeting != null ? everyMeeting.data?.find((m) => m.id === askedMeeting) : undefined;
    const [followedMeeting, setFollowedMeeting] = useState<number | null>(null);
    if (linkedMeeting && followedMeeting !== linkedMeeting.id) {
        setFollowedMeeting(linkedMeeting.id);
        setMonth(dayKey(linkedMeeting.startsAt).slice(0, 7));
        setOpen(linkedMeeting);
    } else if (askedMeeting == null && followedMeeting != null) {
        setFollowedMeeting(null);
    }
    const closeMeeting = () => {
        setOpen(null);
        if (params.has("meeting")) {
            params.delete("meeting");
            setParams(params, { replace: true });
        }
    };
    const [openFollowUp, setOpenFollowUp] = useState<CalendarFollowUp | null>(null);
    const [day, setDay] = useState<string | null>(null);
    const [editing, setEditing] = useState<Meeting | null>(null);
    const first = `${month}-01`;
    const monthEnd = addDays(`${addMonths(month, 1)}-01`, -1);
    const gridStart = startOfWeek(first);
    const keys = Array.from({ length: Math.ceil((daysBetween(gridStart, monthEnd) + 1) / 7) * 7 }, (_, i) => addDays(gridStart, i));
    const query = useMeetings({ domain, from: keys[0], to: keys[keys.length - 1] });
    // what the details show is the meeting as it is now: saved notes show at once
    const current = open ? (query.data ?? []).find((m) => m.id === open.id) ?? everyMeeting.data?.find((m) => m.id === open.id) ?? open : null;
    const proton = permissions.has(P.PROTON_USE);
    const followUpQuery = useProtonCalendar(keys[0], keys[keys.length - 1], proton);
    const followUps = proton ? calendarFollowUps(followUpQuery.data) : [];
    const items: DayItem[] = [
        ...(query.data ?? []).map((m) => ({ at: m.startsAt, meeting: m })),
        ...followUps.map((f) => ({ at: f.at, followUp: f })),
    ].sort((a, b) => a.at.localeCompare(b.at));
    const byDay = new Map<string, DayItem[]>();
    for (const item of items) {
        byDay.set(dayKey(item.at), [...(byDay.get(dayKey(item.at)) ?? []), item]);
    }
    const p = partsOf(first);
    const count = (query.data ?? []).filter((m) => dayKey(m.startsAt).startsWith(month)).length;
    const followUpCount = followUps.filter((f) => dayKey(f.at).startsWith(month)).length;
    const holidays = holidayDays(useHolidays(p.year).data);

    const chip = (item: DayItem) => {
        if (item.followUp) {
            const f = item.followUp;
            return <CalendarFollowUpChip key={followUpKey(f)} item={f} onOpen={() => { setDay(null); setOpenFollowUp(f); }} />;
        }
        const m = item.meeting;
        return (
            <button key={`m${m.id}`} type="button" className="mcal-mtg" title={`${fmtRange(m.startsAt, m.endsAt)} · ${m.topic || meetingTitle(m)}`}
                onClick={() => { setDay(null); setOpen(m); }}>
                <span className="t">{fmtTime(m.startsAt)}</span>
                <span className="tp">{m.topic || "Meeting"}</span>
                <span className="w">{m.project?.title ?? "General"}</span>
            </button>
        );
    };
    const dayCount = (k: string) => {
        const list = byDay.get(k) ?? [];
        return countWords(list.filter((i) => i.meeting).length, list.filter((i) => i.followUp).length);
    };

    return (
        <div className="page">
            <PageHead title="Calendar"
                sub={proton
                    ? `The meetings you can see in ${DOMAIN_LABEL[domain]} and what Proton keeps track of for you, a month at a time`
                    : `The meetings you can see in ${DOMAIN_LABEL[domain]}, a month at a time`} />
            <Panel title={`${MONTHS_LONG[p.month]} ${p.year}`}
                sub={query.isPending ? "…" : `${countWords(count, followUpCount)} in ${MONTHS_LONG[p.month]}`}
                tools={
                    <div className="row" style={{ gap: 6 }}>
                        <button className="btn btn-sm btn-quiet" aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))}><Icon name="chevronLeft" /></button>
                        <button className="btn btn-sm" disabled={month === today.slice(0, 7)} onClick={() => setMonth(today.slice(0, 7))}>Today</button>
                        <button className="btn btn-sm btn-quiet" aria-label="Next month" onClick={() => setMonth(addMonths(month, 1))}><Icon name="chevronRight" /></button>
                    </div>
                }>
                {proton && loadFailed(followUpQuery) && (
                    <LoadError error={followUpQuery.error} retry={() => followUpQuery.refetch()} what="what Proton keeps track of for you" />
                )}
                {query.isPending ? <SkeletonLines lines={6} />
                    : loadFailed(query) ? <LoadError error={query.error} retry={() => query.refetch()} what="the meetings" />
                        : (
                            <div className="mcal-grid">
                                {keys.slice(0, 7).map((k) => <div key={k} className="mcal-wd">{DAYS[partsOf(k).weekday]}</div>)}
                                {keys.map((k) => {
                                    const dayItems = byDay.get(k) ?? [];
                                    const holiday = k.startsWith(month) ? holidays.get(k) : undefined;
                                    return (
                                        <div key={k} role="group" aria-label={holiday ? `${fmtDayDateY(k)}, ${holiday.name}${holidayFromLabel(holiday, k) ? ` ${holidayFromLabel(holiday, k)}` : ""}` : fmtDayDateY(k)}
                                            className={cx("mcal-cell", !k.startsWith(month) && "out", holiday && "holiday", k === today && "today")}>
                                            <div className="mcal-day">{partsOf(k).day}{k === today && <span className="mcal-today">Today</span>}</div>
                                            {holiday && <span className="mcal-hol" title={holidayFromLabel(holiday, k) ? `${holiday.name}: paid ${holidayFromLabel(holiday, k)}` : `${holiday.name}: a paid day off`}>{holiday.name}{holidayFromLabel(holiday, k) ? ` · ${holidayFromLabel(holiday, k)}` : ""}</span>}
                                            {dayItems.slice(0, SHOWN).map(chip)}
                                            {dayItems.length > SHOWN && (
                                                <button type="button" className="mcal-more" onClick={() => setDay(k)}>+{dayItems.length - SHOWN} more</button>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
            </Panel>
            {day && (
                <Modal title={fmtDayDateY(day)} sub={dayCount(day)} onClose={() => setDay(null)}>
                    <div className="mcal-day-list">{(byDay.get(day) ?? []).map(chip)}</div>
                </Modal>
            )}
            {current && <MeetingDetails meeting={current} onClose={closeMeeting} onEdit={() => { setEditing(current); closeMeeting(); }} />}
            {editing && <MeetingModal domain={domain} meeting={editing} onClose={() => setEditing(null)} />}
            {openFollowUp && <CalendarFollowUpDetails item={openFollowUp} onClose={() => setOpenFollowUp(null)} />}
        </div>
    );
}

/** One meeting: when, what it is about, who set it, who is invited, and its description. */
function MeetingDetails({ meeting: m, onClose, onEdit }: { meeting: Meeting; onClose: () => void; onEdit: () => void }) {
    const navigate = useNavigate();
    const permissions = usePermissions();
    const canChange = useCanChangeMeeting();
    // a company-wide meeting is shown in the business the page is in
    const here = useDomain();
    const domain = (m.domain as Domain | null) ?? here;
    const projectPath = m.project && `projects/${m.project.id}?tab=meetings`;
    const opens = projectPath && canOpen(permissions, domain, projectPath);

    return (
        <Modal title={m.topic || meetingTitle(m)} sub={`${fmtDayDateY(m.startsAt)} · ${fmtRange(m.startsAt, m.endsAt)}`} onClose={onClose}
            foot={
                <>
                    <span className="grow" />
                    {canChange(m) && <button className="btn" onClick={onEdit}><Icon name="edit" />Edit</button>}
                    <button className="btn btn-primary" onClick={onClose}>Close</button>
                </>
            }>
            <dl className="mcal-facts">
                <dt>When</dt>
                <dd>{fmtDayDateY(m.startsAt)}, {fmtRange(m.startsAt, m.endsAt)} <span className="muted">· {fmtDur(m.minutes)}</span></dd>
                <dt>About</dt>
                <dd>
                    {m.project ? (
                        opens ? (
                            <span className="row link-quiet" style={{ gap: 6, cursor: "pointer" }} {...clickable(() => navigate(`/${domain}/${projectPath}`), "link")}>
                                <ProjectTile icon={m.project.icon} tint={m.project.tint} size="sm" />{m.project.title}
                            </span>
                        ) : (
                            <span className="row" style={{ gap: 6 }}><ProjectTile icon={m.project.icon} tint={m.project.tint} size="sm" />{m.project.title}</span>
                        )
                    ) : `General meeting · ${m.domain ? DOMAIN_LABEL[m.domain] : "the whole company"}`}
                </dd>
                <dt>{m.project ? "Invited" : "With"}</dt>
                <dd>{m.attendees.length ? <MeetingNames people={m.attendees} /> : <span className="muted">Nobody invited: everyone on the project sees it</span>}</dd>
                {m.createdBy && (
                    <>
                        <dt>Set by</dt>
                        <dd><PersonName person={m.createdBy} /></dd>
                    </>
                )}
                {m.description && (
                    <>
                        <dt>Description</dt>
                        <dd className="desc">{m.description}</dd>
                    </>
                )}
            </dl>
            <MeetingNotes meeting={m} />
        </Modal>
    );
}
