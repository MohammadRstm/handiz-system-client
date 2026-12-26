import { describe, expect, it } from "vitest";
import { daysLabel, kindOf, monthEnd } from "./periods";
import { isDay, isMonthKey } from "./time";

const TODAY = "2026-12-26";

describe("periods", () => {
    it("name their days, with the year once it isn't this one", () => {
        expect(daysLabel("2026-11-01", "2026-11-30", TODAY)).toBe("Nov 1 – Nov 30");
        expect(daysLabel("2026-11-05", "2026-11-05", TODAY)).toBe("Nov 5");
        expect(daysLabel("2025-11-01", "2025-11-30", TODAY)).toBe("Nov 1 – Nov 30, 2025");
        expect(daysLabel("2025-12-01", "2026-01-31", TODAY)).toBe("Dec 1, 2025 – Jan 31, 2026");
    });

    it("know the period some days are exactly", () => {
        const kinds = ["month", "quarter", "30d"] as const;
        expect(kindOf(kinds, { from: "2026-12-01", to: TODAY }, TODAY)).toBe("month");
        expect(kindOf(kinds, { from: "2026-10-01", to: TODAY }, TODAY)).toBe("quarter");
        expect(kindOf(kinds, { from: "2026-11-01", to: "2026-11-30" }, TODAY)).toBeNull();
    });

    it("end a month on its last day", () => {
        expect(monthEnd("2026-02")).toBe("2026-02-28");
        expect(monthEnd("2028-02")).toBe("2028-02-29");
        expect(monthEnd("2026-12")).toBe("2026-12-31");
    });

    it("tell a real day or month from anything else a link may hold", () => {
        expect(["2026-12-26", "2028-02-29"].every(isDay)).toBe(true);
        expect(["2026-02-29", "2026-13-01", "2026-1-1", "", null, 20261226, "2026-12-26T00:00"].some(isDay)).toBe(false);
        expect(isMonthKey("2026-11")).toBe(true);
        expect(["2026-13", "2026-11-01", "", null].some(isMonthKey)).toBe(false);
    });
});
