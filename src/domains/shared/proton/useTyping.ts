import { useEffect, useState } from "react";
import { useReducedMotion } from "@/shared/hooks/useReducedMotion";

/** Tests turn typing off, so an answer is on screen as soon as it is in; its own tests turn it back on. */
export const TYPING = { on: true };

/** The slowest it types, in characters a millisecond. */
const SLOWEST = 0.05;
/** The further the text has got ahead, the faster it types, so it is never far behind: about this long. */
const CATCH_UP_MS = 1_000;

/** How much of the start two texts share. */
function shared(a: string, b: string): number {
    const most = Math.min(a.length, b.length);
    let i = 0;
    while (i < most && a[i] === b[i]) i++;
    return i;
}

/** The end of the last whole word within the first `at` characters: a word shows once all of it is there. */
function wholeWords(text: string, at: number): number {
    if (at >= text.length) return text.length;
    let end = Math.floor(at);
    while (end > 0 && !/\s/.test(text[end])) end--;
    return end;
}

/**
 * How much of a growing text to show, so that text which arrives in lumps reads as if it were being typed.
 * `fromStart` types what is there when it first shows too; otherwise only what is added later. Text that changes
 * before the point reached (a later step's answer in place of an earlier one's) is typed again from where they part.
 * Someone who asked for less motion sees all of it at once (`still`).
 */
export function useTyping(text: string, fromStart: boolean): { shown: string; typing: boolean; still: boolean } {
    const still = useReducedMotion() || !TYPING.on;
    const [state, setState] = useState({ text, at: fromStart ? 0 : text.length });
    let now = state;
    if (state.text !== text) {
        now = { text, at: Math.min(state.at, shared(state.text, text)) };
        setState(now);
    }

    const typing = !still && now.at < text.length;
    useEffect(() => {
        if (!typing) return;
        let last = performance.now();
        let frame = requestAnimationFrame(function type(time) {
            const passed = Math.max(0, time - last);
            last = time;
            setState((s) => {
                const left = s.text.length - s.at;
                return left <= 0 ? s : { ...s, at: Math.min(s.text.length, s.at + Math.max(SLOWEST, left / CATCH_UP_MS) * passed) };
            });
            frame = requestAnimationFrame(type);
        });
        return () => cancelAnimationFrame(frame);
    }, [typing]);

    return { shown: typing ? text.slice(0, wholeWords(text, now.at)) : text, typing, still };
}
