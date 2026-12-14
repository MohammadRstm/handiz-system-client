import { COMPANY_MARK, COMPANY_MARK_BOX } from "./companyMark";

/*
 * The default picture of someone without a photo: the company's mark (BAD.'s rooster-horse) on a round tile, its
 * colours picked from the person's name. The same name always gives the same picture, for everyone, so nothing needs
 * storing. An uploaded photo wins.
 */

/** Tile and mark colours, from the Demo System's palette: soft greens and greys. */
const TINTS: readonly (readonly [string, string])[] = [
    ["#E3FBE1", "#17611A"],
    ["#EEEEEE", "#1A1A1A"],
    ["#D7F5D4", "#0B5A0A"],
    ["#DCDCDC", "#2E2E2E"],
    ["#A8F5A2", "#0B5A0A"],
    ["#F3F3F3", "#4A4A4A"],
    ["#1A1A1A", "#FFFFFF"],
    ["#E6F2E5", "#1E7A1B"],
];
const cache = new Map<string, string>();

function hash(text: string): number {
    let h = 0;
    for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
    return Math.abs(h);
}

export function avatarUri(name: string): string {
    const cached = cache.get(name);
    if (cached) return cached;
    const [tile, ink] = TINTS[hash(name) % TINTS.length];
    // the mark is wide, so it sits in the middle 62% of the circle's width
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">`
        + `<circle cx="50" cy="50" r="50" fill="${tile}"/>`
        + `<svg x="19" y="25.6" width="62" height="50.5" viewBox="${COMPANY_MARK_BOX}"><path fill="${ink}" d="${COMPANY_MARK}"/></svg>`
        + `</svg>`;
    const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    cache.set(name, uri);
    return uri;
}

export function initials(name: string): string {
    const parts = String(name || "").trim().split(/\s+/);
    return ((parts[0] || "")[0] || "") + ((parts[1] || "")[0] || "");
}
