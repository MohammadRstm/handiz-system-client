import { useState } from "react";
import { useSearchParams } from "react-router";
import { companyToday, daysBetween, isDay } from "@/shared/format/time";

/** Two days ("yyyy-MM-dd"), both counted. */
export type Days = { from: string; to: string };

export const sameDays = (a: Days, b: Days) => a.from === b.from && a.to === b.to;

/** The link's parameters for the days a page's figures cover: ?from=2026-11-01&to=2026-11-30. */
export const DAYS = ["from", "to"] as const;

type DayLimits = {
    /** The first day the page has figures for. */
    first?: string;
    /** The most days it shows at once. */
    maxDays?: number;
};

/** The days a link names, ending today at the latest; null when it names none the page can show. */
export function linkedDays(params: URLSearchParams, { first, maxDays }: DayLimits = {}, today = companyToday()): Days | null {
    const from = params.get("from"), last = params.get("to");
    if (!isDay(from) || !isDay(last)) return null;
    const to = last > today ? today : last;
    if (from > to || (first && from < first) || (maxDays && daysBetween(from, to) + 1 > maxDays)) return null;
    return { from, to };
}

/**
 * Something a page lets people choose that its link may name too: Proton, or a shared link, opens a page's figures on
 * some days, a project or a month (26 December 2026). The page shows what the link names until the person picks
 * something themselves, which takes it out of the link; the page's own choice is never overwritten by a link.
 * `names` are the link's parameters, and `read` the choice they stand for, or null when they name none.
 */
export function useLinkedChoice<C>(names: readonly string[], read: (params: URLSearchParams) => C | null, initial: C | (() => C)): [C, (next: C) => void] {
    const [params, setParams] = useSearchParams();
    const [own, setOwn] = useState(initial);
    const choose = (next: C) => {
        setOwn(() => next);
        if (!names.some((name) => params.has(name))) return;
        names.forEach((name) => params.delete(name));
        setParams(params, { replace: true });
    };
    return [read(params) ?? own, choose];
}
