import type { Schemas } from "@/api/types";
import { AREAS } from "@/app/routing/areas";
import { companyToday, daysBetween, fmtDate, fmtDayDate, fmtDur, fmtH, fmtMinutes, fmtMonthY, fmtRange, fmtTime, dayKey } from "@/shared/format/time";
import type { IconName } from "@/shared/icons/icons";
import { holidayDaysText } from "../holidays/holidayCalendar";

export type Notification = Schemas["NotificationResponse"];

/** Who is reading: their words ("your", "you can log work") and their pages depend on it. */
export type Reader = {
    userId: number;
    isAdmin: boolean;
    /** Their meetings are on the company overview. */
    isSuperAdmin?: boolean;
    /** They log Design work and keep it in My work: the words about logging are for them. */
    logsWork: boolean;
    /** Their own business, or the one they are looking at; a notification about a project uses the project's. */
    domain: "design" | "execution" | null;
};

export type NotificationView = {
    text: string;
    sub?: string;
    icon: IconName;
    /** Where a click goes, if anywhere. Checked against the reader's permissions before going. */
    route?: string;
    /** A client's page needs the client's business, which the notification doesn't carry. */
    clientId?: number;
};

type Payload = Record<string, unknown>;

const s = (v: unknown) => (typeof v === "string" ? v : "");
const n = (v: unknown) => (typeof v === "number" ? v : 0);
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const ROLE: Record<string, string> = { super_admin: "super admin", admin: "admin", employee: "employee" };
const BLOCKED_KIND: Record<string, string> = {
    expense: "An expense", material_add: "New expenses", material_update: "An expense change", labour_week: "A labour week",
    work_entry_create: "Logged hours", work_entry_update: "Changed hours", payment: "A lower payment", pricing: "A lower supervision rate",
    boq_agree: "Agreeing a BOQ or VO", boq_withdraw: "Withdrawing the agreement of a BOQ or VO", pay_change: "A pay change",
    work_entry_time_off: "Hours on a day off",
};
const areaLabel = (d: unknown) => AREAS[d as "design" | "execution"]?.label ?? "";

/** A social media post's time as its notification states it: the company day and time the API worked out, or else the instant. */
function postTime(p: Payload): string | undefined {
    const [h, m] = s(p.time).split(":").map(Number);
    if (s(p.day) && s(p.time) && !Number.isNaN(h) && !Number.isNaN(m)) return `${fmtDayDate(s(p.day))} at ${fmtMinutes(h * 60 + m)}`;
    return s(p.scheduledAt) ? `${fmtDayDate(s(p.scheduledAt))} at ${fmtTime(s(p.scheduledAt))}` : undefined;
}

/** "Facebook", "Facebook and Instagram": the platforms a post went to, as the payload names them (a list or a text). */
function postPlatforms(p: Payload): string {
    const list = Array.isArray(p.platforms) ? (p.platforms as unknown[]).filter((x): x is string => typeof x === "string") : [];
    const names = list.length ? list : s(p.platforms) ? [s(p.platforms)] : [];
    return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0] ?? s(p.where);
}

/**
 * The words, icon and link of each notification (the prototype's HL.notify calls, in its voice). The API only
 * stores the kind, who, the project, the subject and a few facts, so the client writes the sentence; kinds the
 * prototype never had are written the same way. Amounts are never in a notification.
 */
export function describe(note: Notification, reader: Reader): NotificationView {
    const p = (note.payload ?? {}) as Payload;
    const who = note.actor?.name ?? "Someone";
    const title = note.project?.title ?? s(p.projectTitle);
    const d = (note.project?.domain as Reader["domain"]) ?? reader.domain;
    const project = note.project && d ? `/${d}/projects/${note.project.id}` : undefined;
    const requirements = project && `${project}?tab=requirements`;
    // the client portal is a Design project's tab
    const discussion = note.project ? `/design/projects/${note.project.id}?tab=portal&part=discussion` : undefined;
    const logsWork = reader.logsWork && d === "design";
    // pages about the reader themself: an employee's own profile or pay; admins have none of their own
    const mine = !reader.isAdmin && reader.domain ? `/${reader.domain}/profile` : undefined;
    // an admin's own page is among the people they manage; a super admin's is in the company area
    const myPage = reader.isSuperAdmin ? "/company/profile" : mine ?? (reader.domain ? `/${reader.domain}/people/${reader.userId}` : undefined);
    const advances = (id?: number) => `/company/salaries?view=advances${id ? `&advance=${id}` : ""}`;
    const by = note.actor ? `By ${who}` : undefined;
    // a social media post (no project): its page
    const post = note.subjectType === "social_post" && note.subjectId ? `/social/posts/${note.subjectId}` : undefined;
    // posts Proton scheduled: the campaign they were made for, otherwise the first post
    // a Meta ad (no project): its page on Ads
    const ad = note.subjectType === "social_ad" && note.subjectId ? `/social/ads/${note.subjectId}` : undefined;
    const scheduledByProton = note.subjectType === "social_campaign" && note.subjectId ? `/social/campaigns/${note.subjectId}` : post;
    // admins keep meetings on their Overview's tab, super admins on the company overview's, Design employees on a page,
    // site staff on their calendar
    const meetings = reader.isSuperAdmin ? "/company/overview?tab=meetings"
        : !d ? undefined
            : reader.isAdmin ? `/${d}/overview?tab=meetings`
                : d === "design" ? "/design/meetings" : "/execution/calendar";
    const when = s(p.startsAt) ? `${fmtDayDate(s(p.startsAt))} · ${fmtRange(s(p.startsAt), s(p.endsAt) || s(p.startsAt))}` : undefined;
    const topic = p.topic ? `: ${s(p.topic)}` : "";
    // a project meeting's people are told its project; a general meeting has none
    const onProject = title ? ` on ${title}` : "";
    // a company holiday: super admins set them on the company calendar, employees see them on their own calendar
    const holiday = (text: string): NotificationView => {
        const days = Array.isArray(p.days) ? (p.days as unknown[]).filter((x): x is string => typeof x === "string") : [];
        const month = (s(p.firstDay) || days[0] || "").slice(0, 7);
        const route = reader.isSuperAdmin ? `/company/calendar${month ? `?month=${month}` : ""}`
            : !reader.isAdmin && reader.domain ? `/${reader.domain}/calendar${month ? `?month=${month}` : ""}` : undefined;
        // days that start at an hour say so: "from 1:00 PM on Thu, Dec 24"
        const starts = Array.isArray(p.starts) ? (p.starts as { day?: unknown; minute?: unknown }[])
            .filter((x) => typeof x?.day === "string" && typeof x?.minute === "number")
            .map((x) => `from ${fmtMinutes(x.minute as number)} on ${fmtDate(x.day as string)}`) : [];
        return { text, sub: [holidayDaysText(days), starts.join(", "), by].filter(Boolean).join(" · ") || undefined, icon: "sun", route };
    };

    switch (note.kind) {
        case "requirement_assigned":
            return { text: `${who} assigned you a requirement on ${title}`, sub: `${s(p.text)}${p.deadline ? ` · due ${fmtDate(s(p.deadline))}` : ""}`, icon: "checkCircle", route: requirements };
        case "requirements_added":
            return {
                text: note.count > 1 ? `${note.count} requirements added to ${title}` : `A requirement was added to ${title}`,
                sub: p.latestText ? `Latest: ${s(p.latestText)}` : undefined, icon: "checkCircle", route: requirements,
            };
        case "requirement_done":
            return { text: `${who} completed a requirement on ${title}`, sub: s(p.text), icon: "checkCircle", route: requirements };
        case "requirement_due_soon":
            return { text: `A requirement on ${title} is due tomorrow`, sub: s(p.text), icon: "clock", route: requirements };
        case "requirement_overdue":
            return { text: `A requirement on ${title} is overdue`, sub: `${s(p.text)}${p.deadline ? ` · was due ${fmtDate(s(p.deadline))}` : ""}`, icon: "alert", route: requirements };

        case "work_logged":
            return {
                text: `${s(p.authorName) || who} logged ${fmtDur(n(p.minutes))} on ${title}`, sub: s(p.description) || undefined, icon: "clock",
                route: note.actor && note.subjectId ? `/design/people/${note.actor.id}?entry=${note.subjectId}` : undefined,
            };
        case "work_digest": {
            const day = dayKey(note.createdAt);
            return {
                text: `${day === companyToday() ? "Today's work" : `Work on ${fmtDate(day)}`}: ${plural(note.count, "entry", "entries")} logged · ${fmtDur(n(p.minutes))}`,
                sub: p.latestName ? `Latest: ${s(p.latestName)} on ${s(p.projectTitle) || title}` : undefined, icon: "clock", route: "/design/activity",
            };
        }
        case "entry_comment":
            return {
                text: `${s(p.authorName) || who} commented on your work entry`,
                sub: `${s(p.entryDescription)}${p.text ? ` - “${s(p.text)}”` : ""}`, icon: "chat",
                route: note.subjectId ? (reader.isAdmin ? `/design/people/${reader.userId}?entry=${note.subjectId}` : `/design/profile?entry=${note.subjectId}`) : undefined,
            };
        case "log_department_blocked":
            return {
                text: note.count > 1
                    ? `${note.count} logs on ${title} wait for approval`
                    : `${s(p.personName) || who}'s hours on ${title} wait for approval`,
                sub: `${s(p.departmentName) || "Their department"} isn't part of the project: approve the hours or turn them down`,
                icon: "clock",
                route: project ? (note.subjectType === "blocked_change" && note.subjectId ? `${project}?blocked=${note.subjectId}` : `${project}?departments=edit`) : undefined,
            };
        case "work_entry_released":
            if (p.turnedDown === true) {
                return { text: `Your hours on ${title} were turned down`, sub: "They weren't logged", icon: "x", route: "/design/my-work" };
            }
            if (p.approved === true) {
                return { text: `Your hours on ${title} were approved`, sub: "They're logged now: don't log them again", icon: "checkCircle", route: "/design/my-work" };
            }
            return p.released === false
                ? { text: `Your hours waiting on ${title} couldn't be added`, sub: `${s(p.reason)} Log them again.`.trim(), icon: "alert", route: "/design/my-work" }
                : {
                    text: note.count > 1 ? `${note.count} of your logs waiting on ${title} went through` : `Your hours waiting on ${title} went through`,
                    sub: "Their department is on the project now: don't log them again", icon: "checkCircle", route: "/design/my-work",
                };
        case "weekly_summary":
            return {
                text: `Weekly summary: you logged ${fmtDur(n(p.minutes))} last week`,
                sub: `Across ${plural(n(p.projects), "project")} · ${plural(n(p.entries), "entry", "entries")}`, icon: "reports", route: "/design/my-work",
            };
        // the morning after a working day logged short: a reminder, as logging stays open all month
        case "hours_missed":
            return {
                text: `You logged ${fmtH(n(p.loggedMinutes))} of the ${fmtH(n(p.requiredMinutes))} ${fmtDate(s(p.day))} asked for`,
                sub: "You can still log the rest this month", icon: "clock", route: "/design/my-work",
            };
        // an admin asked them, from the Overview's "not logged this week" page, to log their hours
        case "hours_reminder":
            return {
                text: `${s(p.senderName) || who} wants you to log your hours for this week now.`,
                sub: p.weekStart ? `Nothing logged since ${fmtDate(s(p.weekStart))}` : undefined, icon: "clock", route: "/design/log-hours",
            };
        case "hours_missed_list": {
            const people = (p.people as { name?: string; loggedMinutes?: number; requiredMinutes?: number }[] | undefined) ?? [];
            return {
                text: `${plural(n(p.count) || people.length, "employee")} logged less than their working day on ${fmtDate(s(p.day))}`,
                sub: people.slice(0, 3).map((x) => `${(x.name ?? "").split(" ")[0]} ${fmtH(x.loggedMinutes ?? 0)} of ${fmtH(x.requiredMinutes ?? 0)}`).join(" · ") || undefined,
                icon: "people", route: "/design/people",
            };
        }

        case "meeting_scheduled":
            return {
                text: `${s(p.authorName) || who} scheduled a meeting on ${title}`,
                sub: when && `${when}${p.topic ? ` · ${s(p.topic)}` : ""}`,
                icon: "calendar", route: meetings,
            };
        // a general meeting's attendees, and a project meeting's invitees
        case "meeting_invited":
            return { text: `${s(p.authorName) || who} invited you to a meeting${onProject}${topic}`, sub: when, icon: "calendar", route: meetings };
        case "meeting_moved":
            return { text: `${s(p.authorName) || who} moved a meeting${onProject}${topic}`, sub: when && `Now ${when}`, icon: "calendar", route: meetings };
        case "meeting_cancelled":
            return { text: `${s(p.authorName) || who} cancelled a meeting${onProject}${topic}`, sub: when, icon: "calendar", route: meetings };
        // 10 minutes before it starts
        case "meeting_soon":
            return {
                text: `Your meeting${onProject}${topic} starts${s(p.startsAt) ? ` at ${fmtTime(s(p.startsAt))}` : " soon"}`,
                sub: when, icon: "calendar", route: meetings,
            };
        case "materials_added":
            return { text: `${who} added ${plural(n(p.count), "expense")} to ${title}`, icon: "list", route: project };
        case "labour_week_submitted":
            return { text: `${who} ${p.updated ? "updated" : "submitted"} a labour report for ${title}`, sub: p.weekStart ? `Week of ${fmtDate(s(p.weekStart))}` : undefined, icon: "projects", route: project };

        case "project_created":
            return { text: `New project added: ${title}`, sub: `Created by ${who}${logsWork ? " · you can log work against it now" : ""}`, icon: "projects", route: project };
        case "project_status_changed": {
            const change = s(p.change);
            const text = change === "complete" ? `${title} was marked completed`
                : change === "hold" ? `${title} was put on hold`
                    : change === "resume" ? `${title} was resumed` : `${title} was reopened`;
            const sub = !logsWork ? by
                : change === "complete" ? "It has been removed from your active projects - your logged work is still in My Work"
                    : change === "hold" ? "New work entries are paused until it resumes" : "You can log work against it again";
            return { text, sub, icon: "projects", route: project };
        }
        case "project_owner_set":
            return { text: `You're now the owner of ${title}`, sub: by ? `Set by ${who}` : undefined, icon: "projects", route: project };
        case "project_nearly_done":
            return { text: `${title} reached ${n(p.progressPct)}% progress`, sub: "Ready to close out?", icon: "trendUp", route: project };
        case "project_idle":
            return { text: `${title} has had no work logged for ${n(p.days)} days`, sub: p.lastWorkOn ? `Last entry: ${fmtDate(s(p.lastWorkOn))}` : "Nothing logged on it yet", icon: "trendUp", route: project };
        case "change_blocked":
            return {
                text: `A change on ${title} was stopped at zero profit`,
                sub: `${BLOCKED_KIND[s(p.kind)] ?? "A change"}${note.actor ? ` by ${who}` : ""} · force it or dismiss it`,
                icon: "alert", route: project && note.subjectId ? `${project}?blocked=${note.subjectId}` : project,
            };
        case "pay_change_held": {
            // super admins only, and never an amount
            const more = n(p.projectCount) > 1 ? ` and ${n(p.projectCount) - 1} more` : "";
            return {
                text: `${s(p.personName) || "Someone"}'s pay change was held at zero profit`,
                sub: `It would take ${title}${more} to zero profit or below${note.actor ? ` · asked by ${who}` : ""} · force it or dismiss it`,
                icon: "alert", route: project && note.subjectId ? `${project}?blocked=${note.subjectId}` : project,
            };
        }
        case "profit_low":
            return { text: `${title} is close to zero profit`, sub: `${n(p.marginPct)}% margin left`, icon: "trendUp", route: project };
        case "profit_at_zero":
            return { text: `${title} is at zero profit or below`, sub: `${n(p.marginPct)}% margin`, icon: "alert", route: project };
        case "project_cost_high":
            return { text: `${title} has used ${n(p.usedPct)}% of its payment in cost`, sub: "Worth a look before it runs over", icon: "trendUp", route: project };
        case "project_closed":
            return { text: `${title} closed at ${n(p.marginPct)}% margin`, sub: by, icon: "trendUp", route: project };

        case "invoice_issued":
            return { text: `${s(p.number) || "An invoice"} was issued`, sub: `${title}${note.actor ? ` · by ${who}` : ""}`, icon: "file", route: project && note.subjectId ? `${project}?invoice=${note.subjectId}` : project };
        case "invoice_overdue": {
            const days = p.dueOn ? daysBetween(s(p.dueOn), companyToday()) : 0;
            return { text: `${s(p.number) || "An invoice"} is ${days > 0 ? `${plural(days, "day")} overdue` : "overdue"}`, sub: title, icon: "alert", route: project && note.subjectId ? `${project}?invoice=${note.subjectId}` : project };
        }
        case "invoice_sent_automatically":
            return {
                text: p.to ? `${s(p.number) || "An invoice"} was emailed to ${s(p.to)}` : `${s(p.number) || "An invoice"} was issued - already paid on account, so not emailed`,
                sub: `${title} · as you scheduled`, icon: "send", route: project && note.subjectId ? `${project}?invoice=${note.subjectId}` : project,
            };
        case "invoice_send_due":
            return {
                text: `A scheduled invoice on ${title} is due to go out`, sub: "There's no email address to send it to - send it yourself",
                icon: "calendar", route: project && note.subjectId ? `${project}?send=${note.subjectId}` : project,
            };
        case "invoice_send_failed":
            return {
                text: `A scheduled invoice on ${title} couldn't be emailed`, sub: `${p.sendTo ? `To ${s(p.sendTo)} · ` : ""}it is tried again every hour`,
                icon: "alert", route: project && note.subjectId ? `${project}?invoice=${note.subjectId}` : project,
            };
        case "invoice_reminder_due":
            return {
                text: `${s(p.number) || "An invoice"} is due a reminder`, sub: `${title} · the client has no email address - chase it yourself`,
                icon: "alert", route: project && note.subjectId ? `${project}?send=${note.subjectId}` : project,
            };
        case "invoice_draft_waiting":
            return {
                text: `A draft invoice on ${title} is still waiting`, sub: p.createdOn ? `Drafted ${fmtDate(s(p.createdOn))} · ready to send to the client` : "Ready to send to the client",
                icon: "file", route: project && note.subjectId ? `${project}?invoice=${note.subjectId}` : project,
            };
        case "payment_recorded":
            return {
                text: `A payment was recorded on ${title}`,
                sub: `${p.invoiceNumber ? `Against ${s(p.invoiceNumber)}` : p.isInitial ? "The initial payment" : "On account"}${note.actor ? ` · by ${who}` : ""}`,
                icon: "card", route: project,
            };
        case "pocket_requested":
            return {
                text: `${title} asks for pocket money`,
                sub: note.actor ? `Asked by ${who} · approve or deny it` : "Raised by the system · approve or deny it",
                icon: "card", route: "/execution/pocket",
            };
        case "pocket_round_off":
            // no amount in a notification: the form works the round-off out from the profit when it opens
            return {
                text: `${title}'s profit can be rounded off`,
                sub: "Move what's over its last whole thousand into the pocket money",
                icon: "card", route: project ? `${project}?money=to-pocket&round=1` : "/execution/pocket",
            };
        case "client_added":
            return { text: `${s(p.organisation) || s(p.name) || "A client"} added as a client`, sub: by, icon: "briefcase", clientId: note.subjectId ?? undefined };

        case "portal_client_message":
            return {
                text: note.count > 1 ? `${note.count} new client messages in ${title}` : `${s(p.authorName) || who} sent a message in ${title}'s client portal`,
                icon: "chat", route: discussion,
            };
        case "portal_client_comment":
            return {
                text: note.count > 1
                    ? `${note.count} new client comments on ${s(p.itemTitle) || "a file"} in ${title}`
                    : `${s(p.authorName) || who} commented on ${s(p.itemTitle) || "a file"} in ${title}`,
                icon: "chat", route: discussion && note.subjectId ? `${discussion}&item=${note.subjectId}` : discussion,
            };
        case "portal_mention":
            return {
                text: `${s(p.authorName) || who} mentioned you in ${title}'s client portal`,
                icon: "chat", route: discussion && note.subjectType === "comment" && note.subjectId ? `${discussion}&item=${note.subjectId}` : discussion,
            };
        case "project_file_comment": {
            // the Project files tab finds the section of the file whose comments it opens
            const files = note.project ? `/design/projects/${note.project.id}?tab=files` : undefined;
            return {
                text: note.count > 1
                    ? `${note.count} new comments on ${s(p.fileTitle) || "a file"} in ${title}`
                    : `${s(p.authorName) || who} commented on ${s(p.fileTitle) || "a file"} in ${title}`,
                icon: "chat", route: files && note.subjectId ? `${files}&comments=${note.subjectId}` : files,
            };
        }

        case "invitation_accepted": {
            const domain = p.domain as Reader["domain"];
            return {
                text: `${who} accepted their invitation`, sub: [ROLE[s(p.role)] ? `${ROLE[s(p.role)][0].toUpperCase()}${ROLE[s(p.role)].slice(1)}` : null, domain ? areaLabel(domain) : null].filter(Boolean).join(" · ") || undefined,
                icon: "userPlus", route: domain && note.subjectId ? `/${domain}/people/${note.subjectId}` : undefined,
            };
        }
        case "role_changed":
            return { text: `You're now ${/^[aeiou]/.test(ROLE[s(p.to)] ?? "") ? "an" : "a"} ${ROLE[s(p.to)] ?? s(p.to)}`, sub: p.automatic ? "After a change to your permissions" : by, icon: "shield", route: mine };
        case "domain_changed":
            return { text: `You were moved to ${areaLabel(p.to) || "another business"}`, sub: by, icon: "shield", route: p.to ? `/${s(p.to)}` : undefined };
        case "team_changed":
            return { text: p.teamId == null ? "You were taken out of your department" : "You were moved to another department", sub: by, icon: "people", route: mine };
        case "permissions_changed": {
            const granted = (p.granted as unknown[] | undefined)?.length ?? 0, revoked = (p.revoked as unknown[] | undefined)?.length ?? 0, reset = (p.reset as unknown[] | undefined)?.length ?? 0;
            const parts = [granted ? `${granted} granted` : null, revoked ? `${revoked} taken away` : null, reset ? "some reset to your role's" : null].filter(Boolean);
            return { text: "Your permissions changed", sub: [parts.join(" · "), by].filter(Boolean).join(" · ") || undefined, icon: "shield", route: mine };
        }
        case "pay_changed": {
            const from = s(p.effectiveFrom);
            return {
                text: from && from > companyToday() ? `Your pay changes from ${fmtDate(from)}` : `Your pay changed${from ? ` from ${fmtDate(from)}` : ""}`,
                // employees don't see their pay, so there is nothing to open
                sub: by, icon: "card", route: undefined,
            };
        }
        case "schedule_changed": {
            const from = s(p.effectiveFrom), when = from ? ` from ${fmtDate(from)}` : "";
            return { text: p.followsDefault ? `You're back on the company's working week${when}` : `Your working schedule changes${when}`, sub: by, icon: "calendar", route: mine };
        }
        case "hours_excused": {
            const month = s(p.month), paid = p.isPaid !== false, days = (p.days as unknown[] | undefined)?.length ?? 0;
            const text = p.kind === 2 ? `${fmtMonthY(month)} ${paid ? "excused" : "marked unpaid"} as a whole`
                : p.kind === 1 ? `${plural(days, paid ? "day off" : "unpaid day off", paid ? "days off" : "unpaid days off")}${paid ? " excused" : ""} in ${fmtMonthY(month)}`
                    : `${fmtH(n(p.minutes))} ${paid ? "excused" : "of unpaid leave"} in ${fmtMonthY(month)}`;
            return { text, sub: by, icon: "checkCircle", route: logsWork ? "/design/projects" : mine };
        }
        case "hours_excuse_reduced": {
            const month = fmtMonthY(s(p.month));
            if (p.wholeMonth === true) {
                return { text: `${who} logged hours in ${month}, which you excused in full`, sub: "The excuse stays: remove it if it no longer applies", icon: "alert", route: `/company/salaries?month=${s(p.month)}` };
            }
            const days = (p.days as unknown[] | undefined)?.length ?? 0;
            const gave = days ? plural(days, "day") : fmtH(n(p.minutes));
            return { text: `${who} logged hours an excuse you gave stood in for`, sub: `${gave} came off it in ${month}, so nothing counts twice`, icon: "checkCircle", route: `/company/salaries?month=${s(p.month)}` };
        }
        case "month_reopened":
            return {
                text: `${s(p.monthName) || fmtMonthY(s(p.month))} is open for logging`,
                sub: `Log the hours you missed until ${s(p.openUntilName) || fmtDate(s(p.openUntil))}`,
                icon: "calendar", route: logsWork ? "/design/my-work" : undefined,
            };
        case "hours_short": {
            const people = (p.people as { name?: string; shortMinutes?: number }[] | undefined) ?? [];
            const count = n(p.count) || people.length;
            return {
                text: `${plural(count, "employee")} finished ${fmtMonthY(s(p.month))} short of their hours`,
                sub: people.slice(0, 3).map((x) => `${(x.name ?? "").split(" ")[0]} ${fmtH(x.shortMinutes ?? 0)}`).join(" · ") || undefined,
                icon: "people", route: `/company/salaries?month=${s(p.month)}`,
            };
        }
        // time off: super admins decide, the employee hears the outcome, and the department hears who is off
        case "time_off_requested":
            return { text: `${s(p.name) || who} asks for time off from ${fmtDate(s(p.firstDay))} to ${fmtDate(s(p.lastDay))}`, sub: "Approve or decline it", icon: "calendar", route: "/company/time-off" };
        case "time_off_undecided":
            return { text: `${s(p.name) || who}'s time off from ${fmtDate(s(p.firstDay))} is still undecided`, sub: "It expires when the day comes", icon: "calendar", route: "/company/time-off" };
        case "time_off_withdrawn":
            return { text: `${s(p.name) || who} took back their request for time off`, sub: `${fmtDate(s(p.firstDay))} to ${fmtDate(s(p.lastDay))}`, icon: "calendar", route: "/company/time-off" };
        case "time_off_ended":
            return { text: `${s(p.name) || who}'s time off was cut short${p.why ? `: ${s(p.why)}` : ""}`, icon: "calendar", route: "/company/time-off" };
        case "time_off_online":
            return { text: `${s(p.name) || who} is on time off but is using the app`, sub: p.lastDay ? `Off until ${fmtDate(s(p.lastDay))}` : undefined, icon: "alert", route: `/company/overview?tab=people&person=${n(p.userId)}` };
        case "time_off_hours":
            // before 26 November 2026 it only said someone off had tried to log hours (subject: the person)
            if (note.subjectType !== "blocked_change") {
                return { text: `${s(p.name) || who} is on time off but tried to log hours`, sub: p.lastDay ? `Off until ${fmtDate(s(p.lastDay))}` : undefined, icon: "alert", route: `/company/overview?tab=people&person=${n(p.userId)}` };
            }
            return {
                text: p.holiday
                    ? `${s(p.name) || who} logged hours on ${s(p.holiday)}, a company holiday${title ? `, on ${title}` : ""}`
                    : `${s(p.name) || who} logged hours on a day of their time off${title ? ` on ${title}` : ""}`,
                sub: `${p.day ? `${fmtDate(s(p.day))}: a` : "A"}pprove them as overtime or as normal hours, or decline them`,
                icon: "clock", route: project && note.subjectId ? `${project}?blocked=${note.subjectId}` : undefined,
            };
        case "holiday_added":
            return holiday(`${s(p.name) || "A holiday"} is a company holiday`);
        case "holiday_changed":
            return holiday(`${s(p.name) || "A company holiday"} changed`);
        case "holiday_removed":
            return holiday(`${s(p.name) || "A holiday"} is no longer a company holiday`);
        case "time_off_hours_decided": {
            const hours = `Your hours${title ? ` on ${title}` : ""}${p.day ? ` on ${fmtDate(s(p.day))}` : ""}`;
            if (p.approved !== true) {
                return { text: `${hours} were declined`, sub: "They weren't logged: that day is part of your time off", icon: "x", route: "/design/my-work" };
            }
            return {
                text: `${hours} were approved${p.asOvertime === true ? " as overtime" : ""}`,
                sub: p.waiting === true ? "They still wait for another approval before they're logged" : "They're logged now: don't log them again",
                icon: "checkCircle", route: "/design/my-work",
            };
        }
        case "time_off_approved":
            return { text: `Your time off from ${fmtDate(s(p.firstDay))} to ${fmtDate(s(p.lastDay))} was approved (${p.isPaid ? "paid" : "unpaid"})`, sub: by, icon: "checkCircle", route: "/design/time-off" };
        case "time_off_declined":
            return { text: `Your time off from ${fmtDate(s(p.firstDay))} to ${fmtDate(s(p.lastDay))} was declined`, sub: by, icon: "calendar", route: "/design/time-off" };
        case "time_off_changed":
            return { text: `Your time off is now ${fmtDate(s(p.firstDay))} to ${fmtDate(s(p.lastDay))} (${p.isPaid ? "paid" : "unpaid"})`, sub: s(p.reason) || by, icon: "calendar", route: "/design/time-off" };
        case "time_off_rejected":
            return { text: `Your time off was taken back from ${fmtDate(s(p.endedOn))}`, sub: `It was ${fmtDate(s(p.firstDay))} to ${fmtDate(s(p.lastDay))}`, icon: "calendar", route: "/design/time-off" };
        case "time_off_expired":
            return { text: `Your request for time off from ${fmtDate(s(p.firstDay))} expired undecided`, sub: `${fmtDate(s(p.firstDay))} to ${fmtDate(s(p.lastDay))}`, icon: "calendar", route: "/design/time-off" };
        case "time_off_starts":
            return { text: `${s(p.name) || who} is off until ${fmtDate(s(p.lastDay))}`, icon: "calendar", route: `/design/people/${n(p.userId)}` };
        case "time_off_back":
            return { text: `${s(p.name) || who} is back at work today`, icon: "calendar", route: `/design/people/${n(p.userId)}` };
        // salary advances: never an amount. Super admins decide, the person hears the outcome
        case "salary_advance_requested":
            return { text: `${s(p.name) || who} asks for a salary advance.`, sub: "Approve or decline it", icon: "card", route: advances(note.subjectId ?? undefined) };
        case "salary_advance_withdrawn":
            return { text: `${s(p.name) || who} took back their request for a salary advance.`, icon: "card", route: advances(note.subjectId ?? undefined) };
        case "salary_advance_approved":
            return { text: "Your salary advance was approved.", sub: by, icon: "checkCircle", route: myPage };
        case "salary_advance_declined":
            return { text: "Your request for a salary advance was declined.", sub: by, icon: "card", route: myPage };
        case "salary_advance_recorded":
            return { text: "A salary advance was recorded for you.", sub: by, icon: "card", route: myPage };
        case "salary_advance_unsettled":
            return { text: `${s(p.name) || who} left with a salary advance still to pay back.`, sub: "Settle what is left", icon: "alert", route: advances() };
        case "boq_submitted":
            return {
                text: `${s(p.authorName) || who} submitted ${s(p.title) ? `the draft “${s(p.title)}”` : "a BOQ draft"} on ${title}`,
                sub: "You can read it and change it", icon: "file",
                route: project && note.subjectId ? `${project}?part=boqs&boq=${note.subjectId}` : project,
            };
        case "boq_draft_edited":
            return {
                text: `${s(p.editorName) || who} changed your BOQ draft${s(p.title) ? ` “${s(p.title)}”` : ""} on ${s(p.projectTitle) || title || "a site"}`,
                sub: "Open it to see what changed: keep the changes or withdraw it", icon: "file",
                route: reader.domain && n(p.projectId) && note.subjectId ? `/${reader.domain}/boq-sites/${n(p.projectId)}?boq=${note.subjectId}` : undefined,
            };
        // social media: the subject is the post, and the payload may quote the start of its own text
        case "social_post_submitted": {
            const asked = postTime(p);
            return {
                text: p.changed === true ? `${who} changed a scheduled post; it waits for approval again` : `${who} sent a post for approval`,
                sub: [s(p.caption), asked && `Asked for ${asked}`].filter(Boolean).join(" · ") || undefined, icon: "clock", route: post,
            };
        }
        case "social_post_approved": {
            const goes = postTime(p);
            return { text: `${who} approved your post`, sub: goes ? `Goes out ${goes}` : "It is going out now", icon: "checkCircle", route: post };
        }
        case "social_post_returned":
            return { text: `${who} sent your post back`, sub: s(p.note) || s(p.caption) || undefined, icon: "edit", route: post };
        case "social_post_published":
            return { text: `Your post is out on ${postPlatforms(p)}`, sub: s(p.caption) || undefined, icon: "checkCircle", route: post };
        case "social_post_failed":
            return {
                text: p.partly === true ? "A post went out only in part" : "A post couldn't be published",
                sub: [s(p.caption), s(p.where) && `Not out: ${s(p.where)}`, p.unsure === true && "Someone has to check a place to see whether it went out"].filter(Boolean).join(" · ") || undefined,
                icon: "alert", route: post,
            };
        case "social_post_missed": {
            const was = postTime(p);
            return { text: "A scheduled post came too late to send", sub: [s(p.caption), was && `It was set for ${was}`].filter(Boolean).join(" · ") || undefined, icon: "clock", route: post };
        }
        case "social_posts_scheduled_by_proton": {
            const count = n(p.count);
            const first = postTime(p);
            const forCampaign = s(p.campaign) ? ` for the campaign ${s(p.campaign)}` : "";
            return {
                text: `${who} scheduled ${count === 1 ? "a post" : `${count} posts`} through Proton${forCampaign}: approval needed`,
                sub: [s(p.caption), first && `${count === 1 ? "It's" : "The first is"} set for ${first}`, "Nothing goes out until it's approved: open to approve, or move back to drafts"].filter(Boolean).join(" · "),
                icon: "calendar", route: scheduledByProton,
            };
        }
        case "social_plan_done": {
            // Proton finished planning the calendar: how many posts for how many campaigns, when the payload says
            const posts = n(p.postsScheduled), campaigns = n(p.campaigns);
            return {
                text: "Proton finished planning the calendar",
                sub: [p.postsScheduled != null && `${plural(posts, "post")}${campaigns ? ` for ${plural(campaigns, "campaign")}` : ""}`, "Nothing goes out until it's approved"].filter(Boolean).join(" · "),
                icon: "calendar", route: "/social/calendar",
            };
        }
        case "social_generation_done": {
            // Higgsfield ended a job this person asked for: what it made is in the library, marked "Made with AI"
            const from = s(p.name) ? `From ${s(p.name)}` : undefined;
            if (s(p.status) === "done") return { text: "Media made with AI is in the library", sub: from, icon: "checkCircle", route: "/social/library" };
            return {
                text: s(p.status) === "refused" ? "Higgsfield refused to make media" : "Media couldn't be made",
                sub: [from, "Nothing was charged; the library says why"].filter(Boolean).join(" · "),
                icon: "alert", route: "/social/library",
            };
        }
        // ads: never an amount; leads: never who
        case "social_ad_rejected":
            return { text: "Meta refused an ad", sub: s(p.name) || undefined, icon: "alert", route: ad ?? "/social/ads" };
        case "social_ad_finished":
            return { text: "A boost has ended", sub: s(p.name) || undefined, icon: "checkCircle", route: ad ?? "/social/ads" };
        case "social_ad_cap_reached":
            return { text: "This month's ad spend reached its cap", icon: "alert", route: "/social/ads" };
        case "social_lead_received": {
            const count = n(p.count);
            return { text: count > 1 ? `${count} new leads` : "A new lead", sub: s(p.campaign) ? `From ${s(p.campaign)}` : undefined, icon: "userPlus", route: "/social/leads" };
        }
        // Proton's follow-ups: only ever to their owner. The text is left out when it holds a figure
        case "proton_follow_up": {
            const heads: Record<string, string> = { reminder: "Reminder", promise: "You said you would", waiting_on: "Still waiting on" };
            return {
                text: s(p.text) ? `${heads[s(p.kind)] ?? "Reminder"}: ${s(p.text)}` : "Something you asked Proton to keep track of is due",
                sub: p.again === true ? "Still open. Mark it done or drop it when it's settled" : undefined,
                icon: "clock", route: reader.domain ? `/${reader.domain}/assistant?view=follow-ups` : undefined,
            };
        }
        case "proton_scheduled_change": {
            const status = s(p.status);
            const heads: Record<string, string> = {
                done: "Done as scheduled", partly: "Only partly done as scheduled", uncertain: "Please check, this may not have been done as scheduled",
                missed: "Not done, its time had long passed",
            };
            return {
                text: `${heads[status] ?? "Couldn't be done as scheduled"}: ${s(p.title)}`,
                sub: status === "done" ? undefined : s(p.message) || undefined,
                icon: status === "done" ? "checkCircle" : "alert",
                route: reader.domain ? `/${reader.domain}/assistant` : undefined,
            };
        }
        case "talent_applications":
            // a job's, or the general pool's; never anything about the people who applied
            return {
                text: note.count > 1 ? `${note.count} people applied` : "Someone applied",
                sub: s(p.job) ? `To ${s(p.job)}` : "To work with the company, with no job in mind",
                icon: "userPlus",
                route: note.subjectType === "job_position" && note.subjectId ? `/talent/jobs/${note.subjectId}` : "/talent/applicants",
            };
        case "social_connection_problem":
            return { text: "The connection to Facebook and Instagram needs attention", sub: n(p.problems) > 0 ? plural(n(p.problems), "problem") : undefined, icon: "alert", route: "/social/accounts" };
        // the reader's own opportunity: its next step is due today
        case "opportunity_step_due":
            return {
                text: s(p.step) ? `Due today: ${s(p.step)}` : "An opportunity's next step is due today",
                sub: [s(p.name), s(p.organisation)].filter(Boolean).join(", ") || undefined,
                icon: "clock",
                route: note.subjectId ? `/leads/opportunities/${note.subjectId}` : "/leads/opportunities",
            };
        // Lead Search: a search or deeper look the reader started has ended; never a lead's own words
        case "lead_search_finished": {
            const ended = s(p.status);
            if (s(p.kind) === "deeper_look") {
                return {
                    text: ended === "completed" ? "The deeper look at a lead is done" : "A deeper look at a lead didn't finish",
                    icon: ended === "completed" ? "checkCircle" : "alert",
                    route: n(p.leadId) > 0 ? `/leads/leads/${n(p.leadId)}` : "/leads/searches",
                };
            }
            const qualified = n(p.qualified);
            return {
                text: ended === "completed" ? `Lead search done: ${qualified > 0 ? plural(qualified, "qualified lead") : "no qualified lead"}`
                    : ended === "cancelled" ? "A lead search was cancelled" : "A lead search didn't finish",
                sub: ended === "completed" && s(p.stopReason) ? "It stopped at a cost cap, keeping what it had found" : undefined,
                icon: ended === "completed" ? "checkCircle" : "alert",
                route: ended === "completed" && qualified > 0 ? "/leads/leads" : "/leads/searches",
            };
        }
        default:
            return { text: note.kind.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()), icon: "bell", route: project };
    }
}
