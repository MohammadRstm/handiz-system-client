import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useOnScreen, useScreen, type OnScreen } from "./protonScreen";

const report = (shown: OnScreen) => renderHook((props: OnScreen) => useOnScreen(props), { initialProps: shown });

describe("what Proton is told a page shows", () => {
    it("is the open page's tab and days, and nothing once it closes", () => {
        const screen = renderHook(() => useScreen());
        expect(screen.result.current).toEqual({});

        const page = report({ tab: "costs", from: "2026-11-01", to: "2026-11-30" });
        screen.rerender();
        expect(screen.result.current).toEqual({ tab: "costs", from: "2026-11-01", to: "2026-11-30" });

        page.rerender({ tab: "billing" });
        screen.rerender();
        expect(screen.result.current).toEqual({ tab: "billing" });

        page.unmount();
        screen.rerender();
        expect(screen.result.current).toEqual({});
    });

    it("joins what a page and a part of it each report", () => {
        const screen = renderHook(() => useScreen());
        const page = report({ tab: "utilization" });
        const part = report({ from: "2026-11-01", to: "2026-11-30" });
        screen.rerender();
        expect(screen.result.current).toEqual({ tab: "utilization", from: "2026-11-01", to: "2026-11-30" });

        part.unmount();
        screen.rerender();
        expect(screen.result.current).toEqual({ tab: "utilization" });
        page.unmount();
    });

    it("leaves out days that aren't a period", () => {
        const screen = renderHook(() => useScreen());
        const page = report({ from: "2026-11-30", to: "2026-11-01" });
        screen.rerender();
        expect(screen.result.current).toEqual({});
        page.unmount();
    });
});
