import type { ProtonActionSummary } from "./protonApi";

/** When the API is asked after a question was stopped or lost: a change it was starting is written down by then. */
export const LOOK = { firstMs: 1_500, againMs: 3_000, tries: 20 };

type Read = () => Promise<{ actions: ProtonActionSummary[]; serverNow: number } | null>;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The changes begun since a question was sent (`sentAt`, by this device's clock), from the API's own record, because
 * the answer about them never arrived. While one is still running, or the API can't be reached, it is asked again for
 * a minute. `wanted` stops it, once nobody is there to tell.
 */
export async function changesSince(sentAt: number, read: Read, wanted: () => boolean): Promise<ProtonActionSummary[]> {
    let made: ProtonActionSummary[] = [];
    for (let i = 0; i < LOOK.tries && wanted(); i++) {
        await wait(i === 0 ? LOOK.firstMs : LOOK.againMs);
        const now = await read();
        if (!now) continue;
        // the record's times are by the API's clock, which it gives to the second
        const since = now.serverNow - (Date.now() - sentAt) - 1_000;
        made = now.actions.filter((a) => a.decidedAt != null && Date.parse(a.decidedAt) >= since && a.outcome !== "closed");
        if (!made.some((a) => a.outcome === "running")) break;
    }

    return made;
}
