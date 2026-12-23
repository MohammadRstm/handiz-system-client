import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TYPING, useTyping } from "./useTyping";

const ANSWER = "Villa Mounir is on hold. Showroom Hamra is due in two weeks, and nobody has logged on it since Monday.";

const typed = (text: string, fromStart = true) =>
    renderHook(({ t }) => useTyping(t, fromStart), { initialProps: { t: text } });

const pass = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

describe("typing an answer out", () => {
    beforeEach(() => {
        TYPING.on = true;
        vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
    });
    afterEach(() => {
        TYPING.on = false;
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it("starts from nothing, shows whole words only, and ends with all of it", () => {
        const { result } = typed(ANSWER);
        expect(result.current).toEqual({ shown: "", typing: true, still: false });

        pass(120);
        const { shown } = result.current;
        expect(shown.length).toBeGreaterThan(0);
        expect(shown.length).toBeLessThan(ANSWER.length);
        expect(ANSWER.startsWith(shown)).toBe(true);
        expect(ANSWER[shown.length]).toBe(" ");

        pass(3_000);
        expect(result.current).toEqual({ shown: ANSWER, typing: false, still: false });
    });

    it("carries on from where it is when more arrives", () => {
        const { result, rerender } = typed("Villa Mounir is on hold. ");
        pass(3_000);
        rerender({ t: ANSWER });
        expect(result.current.typing).toBe(true);
        expect(result.current.shown.startsWith("Villa Mounir is on")).toBe(true);
        pass(3_000);
        expect(result.current.shown).toBe(ANSWER);
    });

    it("types again from where a later step's answer differs", () => {
        const { result, rerender } = typed("Let me check the projects.");
        pass(3_000);
        rerender({ t: "Let me see: two are late." });
        expect(result.current).toEqual({ shown: "Let me", typing: true, still: false });
    });

    it("shows an answer that was already there at once, and types only what is added", () => {
        const { result, rerender } = typed("Villa Mounir is on hold.", false);
        expect(result.current).toEqual({ shown: "Villa Mounir is on hold.", typing: false, still: false });
        rerender({ t: ANSWER });
        expect(result.current.typing).toBe(true);
    });

    it("shows everything at once to someone who asked for less motion", () => {
        vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
        expect(typed(ANSWER).result.current).toEqual({ shown: ANSWER, typing: false, still: true });
    });
});
