import { useSyncExternalStore } from "react";
import { applyTheme } from "./theme";

/*
 * The company's look (Settings → Company → Branding; the API's docs/company.md, "Branding"):
 * - its name, which the app goes by wherever it names itself (BAD. until the company is named);
 * - its theme, set as data-brand on <html>, and its orb's colours, as data-orb (brand.css holds what each changes).
 * The defaults set neither attribute, so the app looks as it always has. The last look is remembered in this browser,
 * so a company with its own look opens in it (the loading screen included) instead of flashing the default while its
 * branding loads. useApplyBranding (useBranding.ts) keeps it in step with the API.
 */

export type BrandTheme = "default" | "monochrome";
export type OrbStyle = "colour" | "greyscale";
export type Brand = { name: string | null; theme: BrandTheme; orbStyle: OrbStyle };

/** What the app is called until the company is named in Settings: here, the demo's lead (ID InDetails in ID). */
export const DEFAULT_APP_NAME = "BAD.";

const KEY = "hl-brand";
const DEFAULT: Brand = { name: null, theme: "default", orbStyle: "colour" };
const listeners = new Set<() => void>();

function read(): Brand {
    try {
        const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Brand> | null;
        return {
            name: typeof saved?.name === "string" && saved.name ? saved.name : null,
            theme: saved?.theme === "monochrome" ? "monochrome" : "default",
            orbStyle: saved?.orbStyle === "greyscale" ? "greyscale" : "colour",
        };
    } catch {
        return DEFAULT;
    }
}

let current: Brand = read();

function attribute(name: string, value: string | null) {
    if (value) document.documentElement.setAttribute(name, value);
    else document.documentElement.removeAttribute(name);
}

export function applyBrand() {
    attribute("data-brand", current.theme === "default" ? null : current.theme);
    attribute("data-orb", current.orbStyle === "colour" ? null : current.orbStyle);
    // the phone's bar follows the theme's top bar
    applyTheme();
}

/** The company's look from its branding; nothing happens when it is the one already shown. */
export function setBrand(next: Brand) {
    const name = next.name || null;
    if (name === current.name && next.theme === current.theme && next.orbStyle === current.orbStyle) return;
    current = { name, theme: next.theme, orbStyle: next.orbStyle };
    applyBrand();
    try {
        if (!name && current.theme === DEFAULT.theme && current.orbStyle === DEFAULT.orbStyle) localStorage.removeItem(KEY);
        else localStorage.setItem(KEY, JSON.stringify(current));
    } catch {
        // Not remembered, still applied.
    }
    listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};

export function useBrand(): Brand {
    return useSyncExternalStore(subscribe, () => current);
}

/** The name the app goes by wherever it names itself: the company's, or BAD. until it is set. */
export function useAppName(): string {
    return useBrand().name || DEFAULT_APP_NAME;
}
