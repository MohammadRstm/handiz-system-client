/**
 * Scrolling to a part of a page Proton named (22 Dec 2026): pages mark their parts with shared/utils/protonSpot.ts.
 * A part is found by its name at the moment it is scrolled to, never by a position, and followed while the page
 * settles, so a part moved up or down its page, or into another section of it, is found all the same.
 */

/** How long a part may take to show (the page loads, then its data): after that the chat says it isn't there. */
export const WAIT_MS = 8_000;
/** How long a list may take to show its rows once the part is there, before the record opens on its own page instead. */
export const ROW_WAIT_MS = 3_000;
/** How long the part stays lit (client.css, proton-spot-lit): long enough to look up from the answer and see it. */
export const LIT_MS = 4_000;
/** The scroll itself is over by then, and the part is where it will be read. */
export const SCROLLED_MS = 600;
/** After the scroll the part is followed, scrolled to again whenever what loads above it pushes it, until it has kept still this long. */
export const FOLLOW_MS = 2_000;
/** And never for longer than this in all, however much the page keeps moving. */
export const FOLLOW_MAX_MS = 6_000;
/** How long a folded part may take to open once its opener is pressed. */
export const OPEN_MS = 1_500;
/** A page being swapped in: an old page's part of the same name is left alone this long. */
const MOVE_MS = 200;
/** What the person does themselves: Proton stops following at once, so it never fights them. */
const THEIR_OWN = ["wheel", "touchmove", "pointerdown", "keydown"] as const;
/** What a part's or a row's appearing changes on the page; an opener's opening too. */
const WATCHED = ["data-proton-spot", "data-proton-row", "data-proton-figure", "aria-expanded"];

const LIT = "proton-spot-lit";
const NAME = /^[a-z][a-z0-9_]*$/;
/** One figure of a strip, marked by its name. */
const figureSelector = (figure: string) => `[data-proton-figure="${figure}"]`;
/** The tab that shows a strip kept behind it, while another tab is on. */
const tabSelector = (spot: string) => `[data-proton-shows="${spot}"][aria-selected="false"]`;
/** A folded part's button that opens it, while it is shut (shared/utils/protonSpot.ts, openerProps). */
const SHUT_OPENER = '[data-proton-opener][aria-expanded="false"]';

export type SpotAsk = { spot: string; row?: { kind: string; id: number } | null; figure?: string | null; label: string };

export type SpotResult = "shown" | "row_shown" | "row_missing" | "missing" | "closed";

/** `moved`: the page is changing. `shown`: told the lit part, once the scroll to it is over. */
type ShowOptions = { moved: boolean; signal?: AbortSignal; shown?: (part: HTMLElement) => void };

function find(selector: string, within: ParentNode = document): HTMLElement | null {
    return within.querySelector<HTMLElement>(selector);
}

const spotSelector = (spot: string) => `[data-proton-spot="${spot}"]`;
const rowSelector = (kind: string, id: number) => `[data-proton-row="${kind}:${id}"]`;

/**
 * Resolves with what `look` finds once the page shows it: looked for again whenever the page changes, never on a
 * clock, and a last time after `ms`. Null when it never shows, or when a newer answer takes over.
 */
function waitFor(look: () => HTMLElement | null, ms: number, signal?: AbortSignal): Promise<HTMLElement | null> {
    return new Promise((resolve) => {
        if (signal?.aborted) return resolve(null);
        const now = look();
        if (now) return resolve(now);
        let done = false;
        const finish = (found: HTMLElement | null) => {
            if (done) return;
            done = true;
            observer.disconnect();
            clearTimeout(timer);
            signal?.removeEventListener("abort", aborted);
            resolve(found);
        };
        const observer = new MutationObserver(() => {
            const found = look();
            if (found) finish(found);
        });
        const aborted = () => finish(null);
        observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: WATCHED });
        const timer = setTimeout(() => finish(look()), Math.max(0, ms));
        signal?.addEventListener("abort", aborted, { once: true });
    });
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const nextFrame = (run: () => void) => {
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(run);
    else setTimeout(run, 16);
};

const reducedMotion = () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function scrollTo(element: HTMLElement, block: ScrollLogicalPosition): void {
    element.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block });
}

/**
 * Scrolls the element into view below the top bar (its scroll-margin, in client.css) and lights it up for LIT_MS.
 * It never takes the keyboard: nothing is focused, so the person can go on typing to Proton.
 */
export function reveal(element: HTMLElement, block: ScrollLogicalPosition = "start"): void {
    scrollTo(element, block);
    const lit = alike(element);
    lit.forEach((e) => e.classList.remove(LIT));
    // restart the light when the same part is asked for twice in a row
    void element.offsetWidth;
    lit.forEach((e) => e.classList.add(LIT));
    setTimeout(() => lit.forEach((e) => e.classList.remove(LIT)), LIT_MS);
}

/** What lights up with an element: a figure the part shows once for each platform lights up on every one of them. */
function alike(element: HTMLElement): HTMLElement[] {
    const figure = element.dataset.protonFigure;
    const part = figure ? element.closest("[data-proton-spot]") : null;
    return part && figure ? [...part.querySelectorAll<HTMLElement>(figureSelector(figure))] : [element];
}

/** The nearest box the element scrolls in, when that isn't the page itself (Proton's own page scrolls in its body). */
function scrollerOf(element: HTMLElement): HTMLElement | null {
    for (let box = element.parentElement; box && box !== document.body && box !== document.documentElement; box = box.parentElement) {
        const { overflowY } = getComputedStyle(box);
        if ((overflowY === "auto" || overflowY === "scroll") && box.scrollHeight > box.clientHeight) return box;
    }
    return null;
}

/** Where the element sits in what scrolls, however far that is scrolled: it changes only when the page moves the element. */
function placeOf(element: HTMLElement, scroller: HTMLElement | null): number {
    const top = element.getBoundingClientRect().top;
    return scroller ? top - scroller.getBoundingClientRect().top + scroller.scrollTop : top + window.scrollY;
}

/**
 * Scrolls to the element and follows it while the page settles: charts, pictures and lists loading above it push it
 * down after the scroll, so it is scrolled to again whenever it moves, until it has kept still for FOLLOW_MS (at most
 * FOLLOW_MAX_MS in all). When the page draws the part anew (a list reloaded, the new page after the old), the new one
 * is found by `look`, by its name. Following stops at once when the person scrolls, clicks or types themselves, or a
 * newer answer takes over. `shown` is told once where the part ended up.
 */
function follow(
    look: () => HTMLElement | null, first: HTMLElement, block: ScrollLogicalPosition,
    { signal, shown }: Pick<ShowOptions, "signal" | "shown">,
): void {
    const started = Date.now();
    let element = first;
    let scroller = scrollerOf(element);
    let place = placeOf(element, scroller);
    let stillSince = started;
    let stopped = false;
    // frames don't run in a hidden tab: this ends the watch all the same
    const cap = setTimeout(() => stop(), FOLLOW_MAX_MS);

    const stop = () => {
        if (stopped) return;
        stopped = true;
        clearTimeout(cap);
        for (const type of THEIR_OWN) window.removeEventListener(type, stop, true);
        signal?.removeEventListener("abort", stop);
    };
    for (const type of THEIR_OWN) window.addEventListener(type, stop, { capture: true, passive: true });
    signal?.addEventListener("abort", stop, { once: true });

    const check = () => {
        if (stopped) return;
        const now = Date.now();
        if (now - stillSince >= FOLLOW_MS || now - started >= FOLLOW_MAX_MS) return stop();
        if (!element.isConnected) {
            const again = look();
            if (again) {
                element = again;
                scroller = scrollerOf(again);
                place = placeOf(again, scroller);
                stillSince = now;
                reveal(again, block);
            }
        } else {
            const moved = placeOf(element, scroller);
            if (Math.abs(moved - place) > 1) {
                place = moved;
                stillSince = now;
                scrollTo(element, block);
            }
        }
        nextFrame(check);
    };

    reveal(element, block);
    if (shown) setTimeout(() => { if (!signal?.aborted && element.isConnected) shown(element); }, SCROLLED_MS);
    nextFrame(check);
}

/**
 * Opens a folded part as the person would, with its opener (a button marked with openerProps): a part that is shut
 * shows only its head. False when it stays shut.
 */
async function unfolded(part: HTMLElement, signal?: AbortSignal): Promise<boolean> {
    const opener = find(SHUT_OPENER, part);
    if (!opener) return true;
    opener.click();
    return (await waitFor(() => (find(SHUT_OPENER, part) ? null : part), OPEN_MS, signal)) !== null;
}

/** The part once the page shows it; one kept behind a tab (the figures on the money and on the work) by pressing that tab first. */
async function shownPart(spot: string, signal?: AbortSignal): Promise<HTMLElement | null> {
    const part = () => find(spotSelector(spot));
    const found = await waitFor(() => part() ?? find(tabSelector(spot)), WAIT_MS, signal);
    if (!found || found === part()) return found;
    found.click();
    return waitFor(part, OPEN_MS, signal);
}

/**
 * Finds the part Proton named on the page, once it shows, opens it when it is folded, and scrolls to it, or to its row
 * or its one figure when Proton named one, following it while the page settles. `moved`: the page is changing, so an old page's part of
 * the same name is left alone for a moment. Says what became of it; nothing is opened here but a folded part.
 */
export async function showSpot(ask: SpotAsk, options: ShowOptions): Promise<SpotResult> {
    if (!NAME.test(ask.spot)) return "missing";
    if (options.moved) await pause(MOVE_MS);
    const start = Date.now();
    const spot = spotSelector(ask.spot);
    const part = await shownPart(ask.spot, options.signal);
    if (!part || options.signal?.aborted) return "missing";
    if (!(await unfolded(part, options.signal))) return options.signal?.aborted ? "missing" : "closed";

    const row = ask.row && NAME.test(ask.row.kind) && Number.isSafeInteger(ask.row.id) && ask.row.id > 0 ? ask.row : null;
    if (row) {
        // the row is looked for in the part (a page may list the same record twice), then on the whole page
        const selector = rowSelector(row.kind, row.id);
        const look = () => {
            const within = find(spot);
            return (within && find(selector, within)) ?? find(selector);
        };
        const found = await waitFor(look, Math.min(start + WAIT_MS, Date.now() + ROW_WAIT_MS) - Date.now(), options.signal);
        if (!found) return "row_missing";
        if (!options.signal?.aborted) follow(look, found, "center", options);
        return "row_shown";
    }

    // a figure the strip doesn't show here (a site has no labour hours) leaves the whole strip lit
    const figure = ask.figure && NAME.test(ask.figure) ? figureSelector(ask.figure) : null;
    const look = () => {
        const within = find(spot);
        return (within && figure ? find(figure, within) : null) ?? within;
    };
    if (!options.signal?.aborted) follow(look, look() ?? part, "start", options);
    return "shown";
}

/**
 * Looks for the part and says what became of it in the chat: a line when it isn't on the page or won't open, and when
 * its row isn't shown, the row's own record opens instead (`opens`, a route of this app) and the chat says so.
 */
export async function scrollToSpot(
    ask: SpotAsk, opens: { path: string; label: string } | null,
    options: ShowOptions & { report?: (message: string) => void; go: (path: string) => void },
): Promise<SpotResult> {
    const result = await showSpot(ask, options);
    if (options.signal?.aborted) return result;
    const label = ask.label || "that part";
    if (result === "missing") options.report?.(`I couldn't find ${label} on this page.`);
    if (result === "closed") options.report?.(`${label.charAt(0).toUpperCase()}${label.slice(1)} is folded away on this page, and I couldn't open it.`);
    if (result === "row_missing" && opens) {
        options.go(opens.path);
        options.report?.(`It isn't shown in ${label} here, so I opened ${opens.label} instead.`);
    }
    return result;
}
