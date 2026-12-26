import { useLocation, useNavigate } from "react-router";
import { usePermissions } from "@/app/permissions/usePermissions";
import { useArea } from "@/app/shell/useArea";
import { stepOf, type ProtonUiCommand } from "../uiCommands";
import { isOn, mayChangePage, type EvidencePlace, type OpenedPage, type ProtonEvidence } from "./guidance";

type Run = (commands: ProtonUiCommand[], report?: (message: string) => void) => string | null;

/** How long the page left behind may take to be as long again as it was, to scroll back down it. */
const BACK_MS = 3_000;

/** Scrolls back to where the person was, once the page is long enough again; not once they scroll themselves. */
function scrollBackTo(y: number) {
    if (y <= 0) return;
    const until = Date.now() + BACK_MS;
    let theirs = false;
    const stop = () => { theirs = true; };
    window.addEventListener("wheel", stop, { once: true, passive: true });
    window.addEventListener("touchmove", stop, { once: true, passive: true });
    const look = () => {
        if (theirs) return;
        if (document.documentElement.scrollHeight - window.innerHeight >= y) window.scrollTo(0, y);
        else if (Date.now() < until) setTimeout(look, 100);
    };
    setTimeout(look, 0);
}

/**
 * Taking the person to where an answer's figures show, with the same commands as "open …" (uiCommands.ts), and back.
 * `run` is the conversation's own, so a newer answer stops what an older one was still scrolling to.
 */
export function useGuidance(run: Run) {
    const location = useLocation();
    const navigate = useNavigate();
    const permissions = usePermissions();
    const area = useArea();

    const stepTo = (place: EvidencePlace) => stepOf(place.opens, permissions, area.kind === "domain" ? area.domain : null);

    /** Opens it, and says from where; null when it isn't theirs to open here. */
    const open = (place: EvidencePlace, report?: (message: string) => void): OpenedPage | null => {
        const step = stepTo(place);
        if (!step) return null;
        const there = step.kind !== "go" || isOn(step.path, location);
        const from = there ? null : { path: location.pathname + location.search, y: window.scrollY };
        run([place.opens], report);
        return { to: step.kind === "go" ? step.path : location.pathname + location.search, from };
    };

    return {
        open,
        /** What of it this person can open here; null when nothing is left, or the API is from before it sent any. */
        openable: (evidence: ProtonEvidence | null | undefined): ProtonEvidence | null => {
            if (!evidence) return null;
            const main = evidence.main && stepTo(evidence.main) ? evidence.main : null;
            const links = evidence.links.filter(stepTo);
            return main || links.length > 0 ? { main, links } : null;
        },
        /** Opens it for an answer still being written, when that takes nothing from the person (guidance.ts). */
        guide: (place: EvidencePlace, askedAt: number, report?: (message: string) => void) => (mayChangePage(askedAt) ? open(place, report) : null),
        back: ({ path, y }: NonNullable<OpenedPage["from"]>) => {
            navigate(path);
            scrollBackTo(y);
        },
    };
}
