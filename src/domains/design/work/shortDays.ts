import { fmtDur } from "@/shared/format/time";
import type { MyShortDay } from "./workApi";

/** What became of a short day's missing hours, in words: made up, excused and still missing, whichever apply. */
export function shortDayWords(d: MyShortDay): string {
    return [
        d.madeUpMinutes > 0 && `${fmtDur(d.madeUpMinutes)} made up`,
        d.excusedMinutes > 0 && `${fmtDur(d.excusedMinutes)} excused`,
        d.missingMinutes > 0 && `${fmtDur(d.missingMinutes)} still missing`,
    ].filter(Boolean).join(", ");
}

/** A month's missing hours in one line: what is still missing, then the days made up. */
export function shortDaysSummary(m: { missingDays: number; missingMinutes: number; madeUpDays: number }): string {
    const days = (n: number) => (n === 1 ? "1 day" : `${n} days`);
    return [
        m.missingDays > 0 ? `${days(m.missingDays)} still short · ${fmtDur(m.missingMinutes)} missing` : "Nothing missing",
        m.madeUpDays > 0 && `${days(m.madeUpDays)} made up`,
    ].filter(Boolean).join(" · ");
}
