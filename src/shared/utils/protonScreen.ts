import { useEffect, useSyncExternalStore } from "react";
import type { Schemas } from "@/api/types";

/*
 * What a page shows that its address doesn't say (26 December 2026): the tab it is on and the days its figures cover.
 * Each page reports its own while it is open, and Proton is told them with a question, so "this period" means the one
 * on the screen. Names and days only: never a figure, a field or anything typed.
 */

type Context = Schemas["ProtonPageContext"];
export type OnScreen = Partial<{
    tab: NonNullable<Context["tab"]>;
    companyTab: NonNullable<Context["companyTab"]>;
    from: string;
    to: string;
}>;

const NOTHING: OnScreen = {};
const reports: { shown: OnScreen }[] = [];
const listeners = new Set<() => void>();
let screen = NOTHING;

function changed() {
    screen = reports.length === 0 ? NOTHING : Object.assign({}, ...reports.map((r) => r.shown));
    listeners.forEach((listener) => listener());
}

/** Reports what the calling page shows for as long as it is open; a page and a part of it may each report their own. */
export function useOnScreen({ tab, companyTab, from, to }: OnScreen): void {
    useEffect(() => {
        const report = { shown: { ...(tab && { tab }), ...(companyTab && { companyTab }), ...(from && to && from <= to && { from, to }) } };
        reports.push(report);
        changed();
        return () => {
            reports.splice(reports.indexOf(report), 1);
            changed();
        };
    }, [tab, companyTab, from, to]);
}

/** What the open page last reported: nothing on a page with neither tabs nor a period. */
export function useScreen(): OnScreen {
    return useSyncExternalStore(
        (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        () => screen,
    );
}
