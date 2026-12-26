import { describe, expect, it } from "vitest";
import { choiceOf, companyPeriod, type PeriodChoice } from "./companyPeriod";

const TODAY = "2026-12-26";

describe("the company overview opened on some days", () => {
    it.each<[string, string, PeriodChoice]>([
        ["2026-12-01", TODAY, { mode: "month" }],
        ["2026-10-01", TODAY, { mode: "quarter" }],
        ["2026-01-01", TODAY, { mode: "year" }],
        ["2026-07-01", "2026-09-30", { mode: "pick", year: 2026, q: 3 }],
        ["2025-01-01", "2025-12-31", { mode: "pick", year: 2025, q: 0 }],
        ["2026-11-01", "2026-11-30", { mode: "custom", from: "2026-11-01", to: "2026-11-30" }],
    ])("shows %s to %s as the picker's own window when it has one", (from, to, choice) => {
        expect(choiceOf({ from, to }, TODAY)).toEqual(choice);
        // whatever it is called, the page covers the days asked for
        expect(companyPeriod(choiceOf({ from, to }, TODAY), TODAY)).toMatchObject({ from, to });
    });
});
