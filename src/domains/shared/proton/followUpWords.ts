import { fmtDayDate, fmtTime } from "@/shared/format/time";
import type { ProtonCommitment } from "./protonApi";

/** "Thu, Dec 17, 9:00 AM": a follow-up's time in company time, as the person set it. */
export function followUpWhen(at: string): string {
    return `${fmtDayDate(at)}, ${fmtTime(at)}`;
}

const KINDS: Record<ProtonCommitment["kind"], string> = {
    promise: "You said you would",
    waiting_on: "Waiting on",
    reminder: "Reminder",
};

/** What kind of thing it is, in the words its notification uses. */
export function followUpKind(kind: ProtonCommitment["kind"]): string {
    return KINDS[kind] ?? "Keeping track";
}

/** Its time, or when it was due, for one line: "due Thu, Dec 17, 9:00 AM", "was due …", or nothing. */
export function followUpDue(c: Pick<ProtonCommitment, "dueAt" | "overdue">): string | null {
    if (!c.dueAt) return null;
    return `${c.overdue ? "was due" : "due"} ${followUpWhen(c.dueAt)}`;
}
