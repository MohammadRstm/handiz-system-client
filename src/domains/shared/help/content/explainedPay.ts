import { P } from "@/app/permissions/codes";
import { or as orFact } from "../helpFacts";
import {
    and, formula, has, link, links, list, note, only, or, para, sees, tracksOwnHours, type Article,
} from "../helpModel";

/** They log Design work. */
const logs = and(sees("design"), has(P.WORK_ENTRY_CREATE, P.WORK_ENTRY_VIEW_OWN));
const seesSalaries = has(P.SALARY_VIEW);

export const explainedPay: Article[] = [
    {
        id: "working-day",
        title: "The working day, required hours and the paid break",
        category: "pay",
        who: or(logs, seesSalaries, has(P.WORKING_TIME_MANAGE), has(P.SCHEDULE_MANAGE)),
        summary: (f) => (f.hasBreak === false && f.day && f.paid
            ? `Your company's day, ${f.day}, has no separate break: all ${f.paid} of it are logged, required and paid.`
            : `A working day asks for its hours minus the break, but the break is paid. ${f.day && f.required && f.paid ? `Your company's day, ${f.day}, asks for ${f.required} of work and pays ${f.paid}.` : ""}`.trim()),
        ask: ["required hours", "working day", "break", "paid break", "lunch", "7 hours", "8 hours", "how many hours a day"],
        blocks: [
            formula("Required hours = the day's span − the break (for a day longer than 6 hours)",
                (f) => (f.hasBreak === false && f.day && f.paid
                    ? `Your company has no break: ${f.day} is ${f.paid}, and all ${f.paid} of work are required and paid.`
                    : f.day && f.breakTime && f.required && f.paid
                        ? `Your company: ${f.day} is ${f.paid}; minus the ${f.breakTime} break, ${f.required} of work is required. All ${f.paid} are paid.`
                        : "9:00 AM to 5:00 PM is 8 hours; minus a 1-hour break, 7 hours of work are required, and all 8 are paid.")),
            list(
                "The break is taken whenever you like, and is always paid without being logged. It is never taken off pay.",
                "With no break set, the whole day is logged and required.",
                "A day of 6 hours or less has no break: all of it is required.",
                (f) => `Working days: ${orFact(f.days, "set by the company")}. Other days are days off.`,
                "Someone can have their own schedule (other days or hours); the break and the overtime rate still come from the company.",
            ),
        ],
        related: ["overtime", "hours-balance", "pay"],
    },
    {
        id: "overtime",
        title: "What counts as overtime",
        category: "pay",
        who: or(logs, has(P.WORK_ENTRY_VIEW_ALL), seesSalaries),
        summary: "Overtime is time outside your hours and all the time worked on a day off. From 1 December 2026, time inside your hours is never overtime: past the required hours it is your break, worked.",
        ask: ["overtime", "what is overtime", "how is overtime calculated", "extra hours", "weekend", "after hours", "late"],
        blocks: [
            para("It is worked out for each person and day (the day an entry starts on), against their schedule that day:"),
            list(
                "**A day off**: every minute is overtime.",
                "**A working day**: minutes before the start or after the end are overtime.",
                "**Inside your hours** from 1 December 2026: never overtime. Logging past the required hours inside them means you worked your break, so a full 9 to 5 is 8 hours of normal work, with no break added and no overtime.",
                "Until then, minutes inside the hours past what the day requires were overtime too (taken from the latest entries).",
            ),
            formula("Overtime = the time outside your hours (from 1 December 2026)",
                (f) => (f.hasBreak === false && f.day
                    ? `Logging all of ${f.day} on a working day is exactly what the day requires: none of it is overtime, only time before or after it.`
                    : f.day && f.required
                        ? `Logging ${f.required} inside ${f.day} takes your break, which counts in your hours: ${f.paid ?? "the whole day"}. Logging all of ${f.day} is your break worked: still ${f.paid ?? "the whole day"}, no overtime. ${f.required} inside and an hour after is an hour of overtime.`
                        : "Logging 7 hours inside 9:00 AM to 5:00 PM takes your break, which counts in your hours: 8. Logging all of 9 to 5 is your break worked: still 8, no overtime. 7 hours inside and an hour after 5:00 PM is 1 hour of overtime.")),
            list(
                "Work past midnight counts on the day it started; the minutes after midnight are outside your hours, so they're overtime.",
                "Overtime depends on your whole day across all projects, not one entry.",
                (f) => `Overtime is paid at the overtime rate set with the pay × ${orFact(f.multiplier, "the company's overtime multiplier")}: the salary ÷ 184 unless set otherwise, whatever the month.`,
            ),
            only(or(tracksOwnHours, seesSalaries), note("For Design employees, overtime first makes up any hours missing that month; only what's left is paid as overtime. The part that made up hours is paid as normal hours.")),
            only(seesSalaries, note("From November 2026 a salary's overtime is paid only for the hours counted past 184 in the month (everything logged, overtime or not, plus paid leave, and from December the break taken each day), or past the month's expected hours when those are more. Joining mid-month doesn't lower it. The latest overtime is the part paid.")),
        ],
        related: ["working-day", "hours-balance", "pay", "overtime-rate"],
    },
    {
        id: "hours-balance",
        title: "Your hours balance: expected, made up, behind and short",
        category: "pay",
        who: or(tracksOwnHours, seesSalaries),
        summary: "Each month compares the hours your working days asked for with the hours you worked inside your hours.",
        ask: ["hours balance", "expected hours", "made up", "short", "behind", "on track", "missing hours", "missed days", "hours ledger"],
        blocks: [
            list(
                "**Expected**: the required hours of each of the month's working days, from the day the person joined (and to their last day, if they left). While the month runs, it counts up to yesterday. From 1 December 2026 the break counts too (8 hours on a 9 to 5): the break you take is added to your hours in, and on a short day the company covers the rest of it.",
                "**Excused**: hours and days a super admin excused; they count as done.",
                "**In hours**: work inside the person's hours.",
                "**Made up**: overtime used to cover missing hours, paid as normal hours. It fills the month's oldest short day first, however little it is short, whether you worked it before or after that day.",
                "**Short**: what is still missing.",
            ),
            formula("Short = Expected − Excused − In hours − Made up (never below 0)"),
            list(
                "**Behind** during the month, **Short** once it has ended; otherwise **On track** or **Complete**; **Excused** when the whole month was excused.",
                "A **missed day** is a working day with no work inside the hours and no excuse.",
                "Today's work already counts, though today isn't expected until it's over.",
                "Nothing carries over: each month starts at zero, and overtime never makes up another month.",
            ),
            only(tracksOwnHours, para("Example: you are 2 hours short on Monday and miss Tuesday (8 hours), then work 8 hours on Saturday. Monday is made up, Tuesday has 6 hours made up and 2 still missing, and Saturday's log stays as it is.")),
            only(tracksOwnHours, para("Your profile shows three figures: **Overtime** (everything outside your schedule), **Made up**, and **Real overtime** (what is left).")),
            note("The balance is for Design's employees. Admins, Execution staff and super admins don't have one."),
            only(seesSalaries, para("After a month ends, Salaries flags those who were short, and you're told on the 1st who was short the month before.")),
        ],
        related: ["overtime", "deductions", "excuses", "closed-months"],
    },
    {
        id: "pay",
        title: "How pay is calculated",
        category: "pay",
        // employees don't see their pay, nor how it's worked out
        who: or(seesSalaries, has(P.EMPLOYEE_PAY_MANAGE)),
        summary: "Pay is a monthly salary, plus overtime, minus any deductions. It is worked out fresh from the records each time.",
        ask: ["how is pay calculated", "salary calculation", "hourly rate", "monthly salary", "pay", "184", "overtime rate", "31 days", "28 days", "pro rata", "overtime pay", "base pay"],
        blocks: [
            para("**A monthly salary**"),
            formula("Pay = salary + overtime pay − deductions",
                "The salary is the same every month, whatever its length. It is shared by working days in a month someone joins or leaves (or has days away): joining halfway pays about half."),
            formula("An hour of a salary this month = salary ÷ the month's paid hours",
                "The paid hours of every working day in the month, the break included. A month with more working days makes each hour worth less: $1,760 is $10 an hour in a month of 22 working days (176 paid hours), $11 in one of 20. It prices deductions, so a missed day always costs that day's share."),
            formula("Overtime pay of a salary = hours counted past 184 (or the month's expected hours, if more) × overtime rate × the company's multiplier",
                "From November 2026. Counted: everything logged, overtime or not, plus paid leave; unpaid leave doesn't count. Joining mid-month doesn't lower the threshold, and the latest overtime is the part paid. The overtime logged under it is still shown, and still makes up missing hours."),
            formula("Overtime rate of a salary = salary ÷ 184, unless set otherwise",
                "Set with the pay, and the same every month while that pay lasts: a $4,232 salary's overtime starts from $23 an hour. An admin can type another rate when setting the pay, and a pay change gets a new one."),
            list(
                "Each day is paid at the salary in force that day: a raise from the 15th pays the days before it at the old salary and the rest at the new one.",
                "Pay is per currency and never converted.",
                "Nothing is stored: a late excuse or a pay change dated in the past changes the figures at once.",
            ),
            only(or(seesSalaries, has(P.EMPLOYEE_PAY_MANAGE)), list(
                "Admins and super admins are paid a fixed monthly salary: they log no hours, so they earn no overtime and nothing is deducted for hours.",
                "Execution staff log no hours, so they're paid their salary.",
            )),
        ],
        related: ["deductions", "overtime", "working-day"],
    },
    {
        id: "deductions",
        title: "Deductions: missed hours and unpaid leave",
        category: "pay",
        who: or(seesSalaries, has(P.EMPLOYEE_PAY_MANAGE)),
        summary: "A month that ends short loses the missing hours, and a whole missed day costs the whole paid day, break included.",
        ask: ["deduction", "deducted", "missed day", "missing hours", "unpaid leave", "salary cut", "why was my pay lower", "short month"],
        blocks: [
            list(
                "Missed hours are deducted once the month has ended and is still short.",
                "A whole missed working day costs the full paid day, break included; missing hours on days you did work cost only those hours.",
                "The deduction never goes above the month's base pay.",
            ),
            formula("Deduction = deducted hours × the month's hourly rate (the salary ÷ the month's paid hours)",
                (f) => (f.required && f.paid
                    ? `With your company's day (${f.required} required, ${f.paid} paid), a missed day costs ${f.paid}; 3 missing hours on a day you worked cost 3 hours.`
                    : "On a 9-to-5 day with a 1-hour break, a missed day costs 8 hours (7 required + the paid break); 3 missing hours on a day you worked cost 3 hours.")),
            list(
                "**Unpaid leave**: unpaid hours come off as they are; an unpaid day off costs the whole paid day; an unpaid month costs the month's salary.",
                "**Paid excuses** deduct nothing.",
            ),
        ],
        related: ["hours-balance", "excuses", "pay"],
    },
    {
        id: "closed-months",
        title: "Closed months",
        category: "pay",
        who: or(logs, seesSalaries),
        summary: "From the 1st, last month is closed: its entries can't change, and its hours are final for pay. There's no button to close a month.",
        ask: ["closed month", "month closed", "can't edit last month", "lock", "month end", "previous month"],
        blocks: [
            list(
                "**For logging**: from the 1st, nobody can add, change or delete last month's entries. On the 1st itself, last month is still open for logging.",
                "**For pay**: from the 1st, last month is over: someone short is flagged, and on a monthly salary the missing hours are deducted.",
                "Nothing is frozen: a correction afterwards is made with an excuse, and a pay change dated in the past re-prices the month.",
            ),
        ],
        related: ["hours-balance", "excuses"],
    },
    {
        id: "excuses",
        title: "Excused hours and days",
        category: "pay",
        who: or(has(P.HOURS_EXCUSE), tracksOwnHours),
        summary: "A super admin can excuse hours, days or a whole month, paid or unpaid. Excused time counts as done.",
        ask: ["excused", "excuse", "day off", "sick", "leave", "vacation", "holiday", "unpaid leave"],
        blocks: [
            list(
                "**Paid** (the default): the hours stop counting as missing; pay is unchanged.",
                "**Unpaid**: the hours stop counting as missing, but on a monthly salary the time is deducted.",
                "A month can be excused afterwards; never a future month, and never by the person themselves.",
            ),
            only(tracksOwnHours, para("You're told when hours of yours are excused, and they show in your hours balance.")),
        ],
        related: ["deductions", "hours-balance"],
    },
    {
        id: "utilization",
        title: "Utilization: logged against expected hours",
        category: "pay",
        who: and(sees("design"), has(P.REPORT_VIEW)),
        summary: "The Utilization tab on Reports shows how much of their expected hours Design employees logged in a month, for each department and each person, and where each person's hours went.",
        ask: ["utilization", "utilisation", "logged vs expected", "capacity", "who is under", "who is over", "expected hours", "department hours", "project mix"],
        blocks: [
            formula("Utilization = hours logged ÷ (expected hours − excused hours)", "160 hours expected, 8 excused and 144 logged: 144 ÷ 152, about 95%."),
            list(
                "**Expected hours**: the required hours of the month's working days, from the day someone joined up to the day they left.",
                "**Excused**: excused hours and days, paid or unpaid, and time off come off what there was to log.",
                "**Overtime**: time past each day's required hours, as employees see it. It can take utilization past 100%.",
                "A department is the one the person is in today.",
            ),
            para("Pick a month: never a future one. This month runs to today. Open a person to see the projects their hours went to, and each one's share."),
            note("Utilization is about hours only, never pay: no salary, shortfall or overtime paid is shown. Admins and site staff don't log hours, so they aren't listed."),
            links(link("Open Utilization", { business: "reports?tab=utilization", only: "design" })),
        ],
        related: ["working-day", "excuses", "overtime"],
    },
    {
        id: "joining-leaving",
        title: "Joining, leaving and coming back",
        category: "pay",
        who: or(seesSalaries, has(P.EMPLOYEE_MANAGE)),
        summary: "Someone is paid from the day they accept their invitation to their last working day. A month partly worked is shared by working days.",
        ask: ["joined mid month", "left mid month", "pro rata", "last working day", "rehired", "came back", "partial month", "pay gap"],
        blocks: [
            list(
                "Their employment starts the day they accept the invitation, and ends on the last working day set when they're deactivated, which is paid.",
                "A monthly salary is shared by working days in a month they joined or left: joining halfway pays about half.",
                "Coming back the next day: nothing changes. Coming back later the same month: you choose whether the days away are paid. Coming back in a later month: a new start, and the time away is unpaid.",
                "A month entirely away isn't listed in Salaries.",
            ),
        ],
        related: ["deactivate", "pay"],
    },
    {
        id: "project-pay-vs-salaries",
        title: "Why Project pay and Salaries don't match",
        category: "pay",
        who: seesSalaries,
        summary: "Project pay shows what each project paid for the hours logged on it. Salaries is what each person is owed. The difference is the paid break and deductions.",
        ask: ["project pay vs salaries", "doesn't match", "difference", "project pay", "labour cost"],
        blocks: [
            list(
                "Project pay prices each entry as Salaries does: hours inside a person's hours (and hours made up) at their rate that day (a salary's rate that month), overtime at their overtime rate × the multiplier. Project cost prices labour the same way, plus the paid break.",
                "It leaves out the paid break and deductions, which belong to the person's month, not to a project.",
                "Time with no pay record on its day is shown as unpriced, and paid 0.",
                "Admins and super admins log no hours; any they logged before counts as normal hours.",
            ),
        ],
        related: ["salaries", "project-cost"],
    },
    {
        id: "work-activity",
        title: "Busy, steady, quiet and idle",
        category: "pay",
        who: has(P.WORK_ENTRY_VIEW_ALL),
        summary: "The activity labels on people and projects come from the last 14 days of logged work.",
        ask: ["busy", "steady", "quiet", "idle", "activity level", "streak", "quiet gap", "workload"],
        blocks: [
            list(
                "**Busy**: 45 hours a week or more over the last 14 days. **Steady**: 15 or more. **Quiet**: any work. Nothing: no work at all.",
                "A project is **idle** after 7 days without work (counted from its start when there's none).",
                "A **quiet gap** on a timeline is 4 or more days without work.",
                "A **streak** is the longest run of days in a row with work, over the last year.",
            ),
        ],
    },
];
