import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, useLocation } from "react-router";
import { describe, expect, it } from "vitest";
import { DAYS, linkedDays, useLinkedChoice } from "./useLinkedChoice";

const TODAY = "2026-12-26";
const read = (search: string, limits = {}) => linkedDays(new URLSearchParams(search), limits, TODAY);

describe("the days a link names", () => {
    it("reads two days, both counted", () => {
        expect(read("from=2026-11-01&to=2026-11-30")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
        expect(read("from=2026-12-26&to=2026-12-26")).toEqual({ from: TODAY, to: TODAY });
    });

    it("ends today at the latest", () => {
        expect(read("from=2026-12-01&to=2026-12-31")).toEqual({ from: "2026-12-01", to: TODAY });
        expect(read("from=2027-01-01&to=2027-01-31")).toBeNull();
    });

    it.each(["", "from=2026-11-01", "to=2026-11-30", "from=2026-11-30&to=2026-11-01", "from=2026-02-31&to=2026-03-05", "from=x&to=2026-11-30"])("reads nothing from %j", (search) => {
        expect(read(search)).toBeNull();
    });

    it("reads nothing the page can't show: too far back, or too many days", () => {
        expect(read("from=2025-01-01&to=2025-01-31", { first: "2025-02-01" })).toBeNull();
        expect(read("from=2025-02-01&to=2025-02-28", { first: "2025-02-01" })).not.toBeNull();
        expect(read("from=2026-11-01&to=2026-11-30", { maxDays: 30 })).not.toBeNull();
        expect(read("from=2026-11-01&to=2026-12-01", { maxDays: 30 })).toBeNull();
    });
});

describe("a choice the page's link may name", () => {
    const at = (path: string) => ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>;
    const open = (path: string) => renderHook(() => ({
        choice: useLinkedChoice(DAYS, (link) => link.get("from"), "own"),
        search: useLocation().search,
    }), { wrapper: at(path) });

    it("is the link's until the person picks, which takes it out of the link and keeps the rest", () => {
        const { result } = open("/financials?tab=costs&from=2026-11-01&to=2026-11-30");
        expect(result.current.choice[0]).toBe("2026-11-01");

        act(() => result.current.choice[1]("picked"));
        expect(result.current.choice[0]).toBe("picked");
        expect(result.current.search).toBe("?tab=costs");
    });

    it("is the page's own when the link names none", () => {
        const { result } = open("/financials?tab=costs");
        expect(result.current.choice[0]).toBe("own");

        act(() => result.current.choice[1]("picked"));
        expect(result.current.choice[0]).toBe("picked");
        expect(result.current.search).toBe("?tab=costs");
    });
});
