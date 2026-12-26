import { fromAssistant } from "@/shared/components/Overlays/assistantLayer";

/*
 * What the person does on the page itself, outside Proton: when they last used it, and whether something they typed
 * is still there. Proton asks before it changes the page under them (guidance.ts).
 */

const USES = ["pointerdown", "keydown", "wheel", "touchmove"] as const;
/** The fields whose words would be lost with the page; a tick or a pick from a list is not writing. */
const NOT_WRITING = ["checkbox", "radio", "range", "button", "submit", "file"];

let usedAt = 0;
const written = new Set<HTMLElement>();

const wordsIn = (field: HTMLElement) =>
    field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement ? field.value : field.isContentEditable ? field.textContent ?? "" : "";

/** Listens for as long as Proton is there; returns what stops it. */
export function watchPageUse(): () => void {
    const used = (e: Event) => {
        if (!fromAssistant(e)) usedAt = Date.now();
    };
    const wrote = (e: Event) => {
        if (fromAssistant(e) || !(e.target instanceof HTMLElement)) return;
        if (e.target instanceof HTMLInputElement && NOT_WRITING.includes(e.target.type)) return;
        written.add(e.target);
    };
    for (const type of USES) window.addEventListener(type, used, { capture: true, passive: true });
    window.addEventListener("input", wrote, true);
    return () => {
        for (const type of USES) window.removeEventListener(type, used, true);
        window.removeEventListener("input", wrote, true);
        usedAt = 0;
        written.clear();
    };
}

/** They clicked, scrolled or typed on the page after that moment. */
export const usedSince = (at: number) => usedAt > at;

/** Something they wrote is still in a field: not sent, not saved, not cleared. */
export function hasUnsentWords(): boolean {
    for (const field of written) {
        if (!field.isConnected) written.delete(field);
        else if (wordsIn(field).trim() !== "") return true;
    }
    return false;
}
