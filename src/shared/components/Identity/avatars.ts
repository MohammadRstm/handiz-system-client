/*
 * The default picture of someone without a photo: the plain anonymous person (a head and shoulders) on a round tile,
 * its colours picked from the person's name so people are told apart. The same name always gives the same picture,
 * for everyone, so nothing needs storing. An uploaded photo wins.
 */

/** Tile and figure colours, from the Demo System's palette: soft greens and greys. */
const TINTS: readonly (readonly [string, string])[] = [
    ["#E3FBE1", "#5CCB57"],
    ["#EEEEEE", "#A3A3A3"],
    ["#D7F5D4", "#1E7A1B"],
    ["#DCDCDC", "#757575"],
    ["#F3F3F3", "#BDBDBD"],
    ["#E6F2E5", "#4CC94A"],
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
    // a head and shoulders, the shoulders cut off by the circle
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">`
        + `<clipPath id="c"><circle cx="50" cy="50" r="50"/></clipPath>`
        + `<g clip-path="url(#c)"><rect width="100" height="100" fill="${tile}"/>`
        + `<circle cx="50" cy="39" r="18" fill="${ink}"/>`
        + `<ellipse cx="50" cy="96" rx="34" ry="30" fill="${ink}"/></g>`
        + `</svg>`;
    const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    cache.set(name, uri);
    return uri;
}

export function initials(name: string): string {
    const parts = String(name || "").trim().split(/\s+/);
    return ((parts[0] || "")[0] || "") + ((parts[1] || "")[0] || "");
}
