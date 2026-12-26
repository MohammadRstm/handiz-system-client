import { boxOf, MARGIN, overlaps, type Box } from "../blob/blobPosition";
import { stepAside, type PanelAside } from "../protonStore";

/** The gap between the part and a panel under it. */
const GAP = 12;
/** Shorter than this, a panel under the part has no room for the answer. */
const MIN_HEIGHT = 300;

/**
 * Where a panel that covers `part` goes so the part is wholly in view: the other side of the window, or under the part
 * when that is as wide as the page. Null to stay: it covers nothing, or there is no such place.
 */
export function clearOfPart(part: Box, panel: Box, frame: { width: number; height: number }): PanelAside | null {
    if (!overlaps(part, panel)) return null;
    const across = { ...panel, x: frame.width - panel.x - panel.width };
    if (!overlaps(part, across)) return { side: across.x < panel.x ? "left" : "right" };
    const top = Math.round(part.y + part.height + GAP);
    return top >= MARGIN && frame.height - MARGIN - top >= MIN_HEIGHT ? { top } : null;
}

/** Proton's panel makes room when it covers the part of the page it has just pointed at. */
export function keepInView(part: HTMLElement) {
    const panel = document.querySelector<HTMLElement>(".proton-panel.bubble");
    const aside = panel && clearOfPart(boxOf(part), boxOf(panel), { width: window.innerWidth, height: window.innerHeight });
    if (aside) stepAside(aside);
}
