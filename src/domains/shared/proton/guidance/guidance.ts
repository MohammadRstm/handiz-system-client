import { useSyncExternalStore } from "react";
import type { Schemas } from "@/api/types";
import { PHONE } from "../blob/blobPosition";
import { panelOpen } from "../protonStore";
import { inVoice } from "../protonVoice";
import { hasUnsentWords, usedSince } from "./pageUse";

/** Where an answer's figures show (26 Dec 2026): the page its main conclusion is on, and up to three others behind it. */
export type ProtonEvidence = Schemas["ProtonEvidence"];
export type EvidencePlace = Schemas["ProtonEvidencePlace"];

/** What became of an answer's main page: opened, from where (null when the person was already on it). */
export type OpenedPage = { to: string; from: { path: string; y: number } | null };

/** An answer's evidence as the chat keeps it. */
export type TurnEvidence = ProtonEvidence & { opened: OpenedPage | null };

/*
 * The person's own choice, in this browser: Proton opens the page it is explaining, or only offers it as a button.
 */
const KEY = "proton:opens-pages";
const listeners = new Set<() => void>();

const stored = () => {
    try {
        return localStorage.getItem(KEY) !== "no";
    } catch {
        return true;
    }
};
let opens = stored();

export function setOpensPages(on: boolean) {
    opens = on;
    try {
        if (on) localStorage.removeItem(KEY);
        else localStorage.setItem(KEY, "no");
    } catch {
        // not remembered: it still holds until the page is loaded again
    }
    listeners.forEach((l) => l());
}

export const useOpensPages = () => useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
}, () => opens);

/** A window, a drawer or a lightbox over the page. */
const OVER_THE_PAGE = ".scrim, .drawer";

/**
 * Whether Proton may change the page without being asked to, for a question sent at `askedAt`. Only when that takes
 * nothing from the person: the chat stays beside the page (not a phone, not Proton's own page), they are still there
 * to see it, no window is open, nothing they wrote is waiting in a field, and they haven't used the page since they
 * asked. Otherwise the page is offered as a button.
 */
export const mayChangePage = (askedAt: number): boolean =>
    opens && window.innerWidth >= PHONE && (panelOpen() || inVoice())
    && document.querySelector(OVER_THE_PAGE) === null && !hasUnsentWords() && !usedSince(askedAt);

/** The person is on `path` already: the same page on the same tab, days and filters. Anything else changes what they see. */
export function isOn(path: string, at: { pathname: string; search: string }): boolean {
    const [page, query = ""] = path.split("?");
    const inOrder = (search: string) => {
        const params = new URLSearchParams(search);
        params.sort();
        return params.toString();
    };
    return page === at.pathname && inOrder(query) === inOrder(at.search);
}
