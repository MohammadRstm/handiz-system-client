import type { ProtonCalendarChange, ProtonCommitment } from "./protonApi";

/** One of Proton's follow-ups on the person's Calendar: something it keeps track of for them, or a change they confirmed for later. */
export type CalendarFollowUp =
    | { type: "commitment"; at: string; commitment: ProtonCommitment }
    | { type: "change"; at: string; change: ProtonCalendarChange };

/** The follow-ups of the API's answer, each at its time (the API sends only those with one), soonest first. */
export function calendarFollowUps(data: { commitments: ProtonCommitment[]; scheduled: ProtonCalendarChange[] } | undefined): CalendarFollowUp[] {
    if (!data) return [];
    const items: CalendarFollowUp[] = [
        ...data.commitments.flatMap((c) => (c.dueAt ? [{ type: "commitment" as const, at: c.dueAt, commitment: c }] : [])),
        ...data.scheduled.map((s) => ({ type: "change" as const, at: s.runAt, change: s })),
    ];
    return items.sort((a, b) => a.at.localeCompare(b.at));
}

/** A key for lists: commitments and changes have ids of their own. */
export function followUpKey(f: CalendarFollowUp): string {
    return f.type === "commitment" ? `c${f.commitment.id}` : `s${f.change.id}`;
}

/** Whether it is over (done, dropped, a reminder that rang, a change that ran, failed or was cancelled): greyed on its day. */
export function followUpClosed(f: CalendarFollowUp): boolean {
    return f.type === "commitment" ? f.commitment.status !== "open" : f.change.status !== "scheduled" && f.change.status !== "executing";
}

const SHORT: Record<ProtonCommitment["kind"], string> = { promise: "Promise", waiting_on: "Waiting on", reminder: "Reminder" };

/** What kind it is, in a word or two for a day's chip. */
export function followUpChipLabel(f: CalendarFollowUp): string {
    return f.type === "commitment" ? SHORT[f.commitment.kind] ?? "Follow-up" : "Change";
}

/** Its own words: what the person said, or the change's title. */
export function followUpText(f: CalendarFollowUp): string {
    return f.type === "commitment" ? f.commitment.text : f.change.title;
}

const CHANGE_STATES: Partial<Record<ProtonCalendarChange["status"], string>> = {
    scheduled: "Waiting for its time",
    executing: "Being made now",
    succeeded: "Done",
    failed: "Not done",
    cancelled: "Cancelled",
};

/** Where it stands, in words. */
export function followUpState(f: CalendarFollowUp): string {
    if (f.type === "change") return CHANGE_STATES[f.change.status] ?? "Over";
    const c = f.commitment;
    return c.status === "done" ? "Done" : c.status === "dropped" ? "Dropped" : c.overdue ? "Open, past its time" : "Open";
}
