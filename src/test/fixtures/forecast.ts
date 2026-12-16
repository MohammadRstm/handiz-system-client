import type { Schemas } from "@/api/types";

/*
 * The company's cash forecast in the API's shape, as of Wednesday 30 September 2026: this month and the next three, in
 * the three cases. Written by hand from docs/finance.md ("The company's cash forecast"): money in at 12,000 USD a month,
 * money out at 6,700 (4,000 of salaries), and what clients owe.
 */

const figures = (inUsd: number, out: number, cumulative: number): Schemas["ForecastFiguresResponse"] =>
    ({ in: inUsd, out, net: Math.round((inUsd - out) * 100) / 100, cumulative });

const month = (on: string, invoicedDue: number, expected: number, cautious: number, worse: number): Schemas["ForecastMonthResponse"] => ({
    month: on, payroll: 4_000, projectCosts: 2_000, overhead: 600, advertising: 100, invoicedDue,
    expected: figures(12_000, 6_700, expected), cautious: figures(8_400, 6_700, cautious), worse: figures(4_800, 6_700, worse),
});

export const forecast: Schemas["CashForecastResponse"] = {
    today: "2026-09-30",
    months: 3,
    salariesIncluded: true,
    country: "Lebanon",
    pace: { received: 12_000, payroll: 4_000, projectCosts: 2_000, overhead: 600, advertising: 100, receiptsMonths: 6, costMonths: 3 },
    thisMonth: {
        month: "2026-09-01", receivedToDate: 5_000, outToDate: 3_650, shareLeft: 0.0333,
        expected: figures(5_400, 3_873.33, 176.67), cautious: figures(5_280, 3_873.33, 56.67), worse: figures(5_160, 3_873.33, -63.33),
    },
    ahead: [
        month("2026-10-01", 2_000, 5_476.67, 1_756.67, -1_963.33),
        month("2026-11-01", 0, 10_776.67, 3_456.67, -3_863.33),
        month("2026-12-01", 0, 16_076.67, 5_156.67, -5_763.33),
    ],
    owed: { overdue: 4_000, overdueLong: 3_000, longDays: 90, dueAhead: 2_000, dueLater: 1_200, atRiskCautious: 3_000, atRiskWorse: 4_000 },
    cases: [
        { case: "expected", income: 1, means: "Money comes in at the recent pace and clients pay as they have lately." },
        { case: "cautious", income: 0.7, means: "Less work and slower payments: money in at 70% of the recent pace, and invoices overdue over 90 days taken as lost." },
        { case: "worse", income: 0.4, means: "A hard turn (the economy, security): money in at 40% of the recent pace, and every overdue invoice taken as lost." },
    ],
    basis: {
        method: "Money in: the average received over the last full months, scaled by each case.",
        assumptions: ["Money in is averaged over 6 full month(s), costs over 3."],
        leftOut: ["One-off company expenses and written-off salary advances: they don't repeat month to month."],
    },
};

/** The same forecast for someone who can't see Salaries: money out before them. */
export const forecastWithoutSalaries: Schemas["CashForecastResponse"] = {
    ...forecast,
    salariesIncluded: false,
    pace: { ...forecast.pace, payroll: null },
    ahead: forecast.ahead.map((m) => ({ ...m, payroll: null })),
    basis: { ...forecast.basis, leftOut: [...forecast.basis.leftOut, "Salaries: only people who can see Salaries get the company's salary total in the forecast."] },
};
