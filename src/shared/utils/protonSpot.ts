import type { Schemas } from "@/api/types";

/**
 * The named parts of a page Proton scrolls to (the API's ProtonSpot, 22 Dec 2026). A page marks each part with
 * `spotProps` (or a shared component's `spot` prop), and each row of a spot's list with `rowProps`; Proton never sends
 * a position, only these names, so a part keeps its name wherever it is moved: mark the component that draws the part,
 * never a wrapper the page puts around it. The scrolling itself is in domains/shared/proton/spots.ts.
 */
export type ProtonSpot = NonNullable<Schemas["ProtonSpot"]>;
export type ProtonRowKind = NonNullable<Schemas["ProtonRefType"]>;
/** One headline figure of a strip, by its meaning (the API's ProtonSpotFigure, 26 Dec 2026): "margin" is the margin on every page. */
export type ProtonSpotFigure = NonNullable<Schemas["ProtonSpotFigure"]>;

/** The attribute that marks a part of a page as a spot; nothing when the part has none. */
export function spotProps(spot: ProtonSpot | null | undefined): { "data-proton-spot"?: ProtonSpot } {
    return spot ? { "data-proton-spot": spot } : {};
}

/** The attribute that marks one figure of a strip; nothing for a figure Proton has no name for. */
export function figureProps(figure: ProtonSpotFigure | undefined): { "data-proton-figure"?: ProtonSpotFigure } {
    return figure ? { "data-proton-figure": figure } : {};
}

/** The attribute of the tab that shows a strip kept behind it: Proton presses it before scrolling, as the person would. */
export function showsProps(spot: ProtonSpot | undefined): { "data-proton-shows"?: ProtonSpot } {
    return spot ? { "data-proton-shows": spot } : {};
}

/** The attribute that marks one row of a spot's list as the record it shows. */
export function rowProps(kind: ProtonRowKind, id: number): { "data-proton-row": string } {
    return { "data-proton-row": `${kind}:${id}` };
}

/**
 * The attributes of the button that opens a folded part (a panel shut to its head, earlier items hidden behind Show):
 * Proton presses it before scrolling to the part, as the person would.
 */
export function openerProps(open: boolean): { "data-proton-opener": ""; "aria-expanded": boolean } {
    return { "data-proton-opener": "", "aria-expanded": open };
}
