/*
 * Where the blob sits: against the left or right edge, at a height kept as a fraction of the window so it stays in
 * the same place when the window changes size. Remembered in this browser with the person's other blob choices.
 */

export type BlobSide = "left" | "right";

/** How Proton looks: the animated orb, or the classic blob it replaced (kept for whoever prefers it). */
export type ProtonLook = "orb" | "blob";

export type BlobPrefs = {
    side: BlobSide;
    /** 0 at the top of the free area, 1 at the bottom. */
    y: number;
    /** No moving shapes: the blob stays still whatever its mood. */
    calm: boolean;
    /** Tucked into the edge, showing only a small tab. */
    tucked: boolean;
    look: ProtonLook;
};

export type Box = { x: number; y: number; width: number; height: number };

/** Narrower than this, Proton is a sheet over the page instead of a panel beside it. */
export const PHONE = 640;

/**
 * The window the blob moves in. `top` is how far down its free area starts (below the top bar) and `bottom` how much
 * is kept clear at the foot (a phone's bottom bar): both measured from the page's styles (--top-h and --bottom-nav-h),
 * and the wide-screen defaults when not given.
 */
export type Frame = { width: number; height: number; top?: number; bottom?: number };

export const DEFAULT_PREFS: BlobPrefs = { side: "right", y: 1, calm: false, tucked: false, look: "orb" };

/** Kept clear of the top bar: its 54px and a margin. */
const TOP = 70;
/** The gap kept between the blob and the window's edges. */
export const MARGIN = 16;
const KEY = "proton:blob";

export function loadPrefs(): BlobPrefs {
    try {
        const stored = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<BlobPrefs> | null;
        if (!stored) return DEFAULT_PREFS;
        return {
            side: stored.side === "left" ? "left" : "right",
            y: typeof stored.y === "number" && stored.y >= 0 && stored.y <= 1 ? stored.y : DEFAULT_PREFS.y,
            calm: stored.calm === true,
            tucked: stored.tucked === true,
            // the orb unless the classic blob was chosen
            look: stored.look === "blob" ? "blob" : "orb",
        };
    } catch {
        return DEFAULT_PREFS;
    }
}

export function savePrefs(prefs: BlobPrefs) {
    try {
        localStorage.setItem(KEY, JSON.stringify(prefs));
    } catch {
        // not remembered: it still moves for now
    }
}

/** The blob's top-left corner in the window for these choices. A height saved low sits just above the bottom bar. */
export function placeOf(prefs: Pick<BlobPrefs, "side" | "y">, viewport: Frame, size: number): { x: number; y: number } {
    const top = viewport.top ?? TOP;
    const span = Math.max(0, viewport.height - top - MARGIN - (viewport.bottom ?? 0) - size);
    return {
        x: prefs.side === "left" ? MARGIN : Math.max(MARGIN, viewport.width - MARGIN - size),
        y: top + span * prefs.y,
    };
}

/** Where a blob dropped at (x, y) settles: the nearer edge, at that height. */
export function snapOf(x: number, y: number, viewport: Frame, size: number): Pick<BlobPrefs, "side" | "y"> {
    const top = viewport.top ?? TOP;
    const span = Math.max(1, viewport.height - top - MARGIN - (viewport.bottom ?? 0) - size);
    return {
        side: x + size / 2 < viewport.width / 2 ? "left" : "right",
        y: Math.min(1, Math.max(0, (y - top) / span)),
    };
}

export function boxOf(element: Element): Box {
    const r = element.getBoundingClientRect();
    return { x: r.left, y: r.top, width: r.width, height: r.height };
}

export const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * The height the blob moves to so it doesn't cover what the person is working with (the focused field, a dialog's
 * buttons, the message composer): just above the first thing it would hide, or just below if there's no room above.
 */
export function clearOf(blob: Box, obstacles: Box[], viewport: Pick<Frame, "height" | "top" | "bottom">): number {
    const top = viewport.top ?? TOP;
    let y = blob.y;
    for (const obstacle of obstacles) {
        if (!overlaps({ ...blob, y }, obstacle)) continue;
        const above = obstacle.y - blob.height - 8;
        y = above >= top ? above : Math.min(obstacle.y + obstacle.height + 8, viewport.height - (viewport.bottom ?? 0) - blob.height - MARGIN);
    }
    return y;
}
