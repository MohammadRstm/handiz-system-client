import { useState } from "react";
import Icon from "@/shared/icons/Icon";
import { isMaking, type SocialGeneration } from "./libraryApi";
import { jobWords, presetWord } from "./makeWords";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * What Higgsfield is making for the library, and what it couldn't make in the last day with the reason. What it made is
 * in the library itself, marked "Made with AI".
 */
export default function MakingStrip({ jobs }: { jobs: SocialGeneration[] }) {
    // failures are shown for a day from when the page was opened: they are also in the notifications
    const [since] = useState(() => Date.now() - DAY_MS);
    const shown = jobs.filter((j) => isMaking(j) || (j.status !== "done" && j.finishedAt != null && new Date(j.finishedAt).getTime() > since));
    if (shown.length === 0) return null;
    return (
        <ul className="lib-making" aria-label="Made with Higgsfield">
            {shown.map((j) => (
                <li key={j.id}>
                    <Icon name={isMaking(j) ? "clock" : "alert"} />
                    <span className="grow">{jobWords(j)} · {presetWord(j.preset)}</span>
                    {j.status === "queued" ? <span className="muted">Waiting to be sent</span>
                        : j.status === "running" ? <span className="muted">Being made…</span>
                            : <span className="err">{j.error ?? "It couldn't be made."}</span>}
                </li>
            ))}
        </ul>
    );
}
