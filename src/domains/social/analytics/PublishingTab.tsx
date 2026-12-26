import { Link } from "react-router";
import StackedColumns from "@/shared/components/Charts/StackedColumns";
import { KpiStrip } from "@/shared/components/Data/Kpi";
import Panel from "@/shared/components/Data/Panel";
import { fmtDate, fmtDateY, fmtNumber } from "@/shared/format/time";
import { cx } from "@/shared/utils/cx";
import { PLATFORM_NAME } from "../posts/postRules";
import { PlatformName } from "../PlatformLogo";
import type { AccountPublishing, Publishing, Slot } from "./analyticsApi";
import { CONFIDENCE, fmtChange, fmtHours, fmtTimes, posts, WEEKDAYS, WEEKDAY_NAME } from "./figures";

/**
 * When and how often to post, from how the company's own posts did: the windows the API recommends, every block of
 * hours something went out in, and how steadily it posted over the period. The page draws; it ranks nothing.
 */
export default function PublishingTab({ data }: { data: Publishing }) {
    return (
        <div className="sa">
            <p className="muted sa-note">
                The windows and the grid stand on everything that went out from {fmtDateY(data.slotsFrom)} to {fmtDateY(data.to)}, in company time.
                When followers are online isn't read from Instagram yet, so they rest on the company's own posts alone.
            </p>
            {data.accounts.length === 0 && <Panel><p className="muted">No account is connected for this choice.</p></Panel>}
            {data.accounts.map((account) => <AccountBlock key={account.accountId} account={account} hours={data.slotHours} />)}
        </div>
    );
}

function AccountBlock({ account: a, hours }: { account: AccountPublishing; hours: number }) {
    const name = PLATFORM_NAME[a.platform];
    const c = a.consistency;
    return (
        <section className="sa-platform" role="group" aria-label={`${name} ${a.name}`}>
            <div className="sa-card-head">
                <strong><PlatformName platform={a.platform} size={18} /></strong>
                <span className="muted">{a.name}</span>
            </div>
            <div className="sa-grid">
                <Panel title="Recommended windows" sub="Where posts did at least as well as usual for their format at the same age, best first."
                    tools={a.windows.length > 0 ? <Link className="btn btn-sm" to="/social/calendar">Open the Calendar</Link> : undefined}>
                    {a.windows.length > 0 ? (
                        <ol className="sa-windows" aria-label={`Recommended windows on ${name}`}>
                            {a.windows.map((w) => (
                                <li key={`${w.weekday}-${w.hour}`}>
                                    <strong>{WEEKDAY_NAME[w.weekday]}, {fmtHours(w.hour, hours)}</strong>
                                    <span>{fmtTimes(w.medianAgainstUsual!)} the usual reach</span>
                                    <span className="muted" title={CONFIDENCE[w.confidence].hint}>{posts(w.sample)} · {CONFIDENCE[w.confidence].label}</span>
                                </li>
                            ))}
                        </ol>
                    ) : (
                        <p className="muted">
                            Not enough posts yet to recommend a time. A window needs 5 posts that can be compared in one block of hours;
                            {" "}{a.compared === 1 ? "1 of this account's posts" : `${fmtNumber(a.compared)} of this account's posts`} can be compared so far.
                        </p>
                    )}
                </Panel>
                <Panel title="When our posts did well" sub={`Each cell is a ${hours}-hour block: the middle post's reach against its usual. A hatched cell has too few posts to say.`}>
                    {a.slots.length > 0 ? <SlotGrid slots={a.slots} hours={hours} label={`When posts on ${name} did well`} /> : <p className="muted">Nothing went out in the last year.</p>}
                </Panel>
            </div>
            <Panel spot="social_consistency" title="Consistency" sub="This period's posts, week by week. Posts and followers are set side by side: one isn't the cause of the other.">
                <KpiStrip spot="social_publishing_figures" items={[
                    { key: "posts", label: "Posts out", value: fmtNumber(c.posts) },
                    { key: "week", label: "Posts a week", value: c.postsPerWeek.toFixed(1) },
                    { key: "gap", label: "Longest gap", value: c.longestGapDays == null ? "–" : c.longestGapDays === 1 ? "1 day" : `${c.longestGapDays} days`, hint: "The most days between one posting day and the next in this period." },
                ]} />
                {c.weeks.length > 1 && (
                    <StackedColumns height={150} title={`Posts a week on ${name}`} series={[{ label: "Posts", color: "var(--accent)" }]}
                        labelEvery={Math.max(1, Math.ceil(c.weeks.length / 6))}
                        data={c.weeks.map((w) => ({
                            label: fmtDate(w.weekStart), values: [w.posts], total: w.posts,
                            tip: `Week of ${fmtDate(w.weekStart)}${w.netFollowers == null ? "" : ` · followers ${fmtChange(w.netFollowers)}`}`,
                        }))} />
                )}
            </Panel>
        </section>
    );
}

/** How a block reads: its ratio when enough posts stand behind it, otherwise that it has too few. */
function cellOf(slot: Slot | undefined) {
    if (!slot) return { text: "", className: "", title: "Nothing went out" };
    if (slot.confidence === "not_enough" || slot.medianAgainstUsual == null) {
        return { text: String(slot.posts), className: "thin", title: `${posts(slot.posts)} out, ${slot.sample} that can be compared: too few to say` };
    }
    const m = slot.medianAgainstUsual;
    return {
        text: fmtTimes(m), className: m >= 1.25 ? "above" : m <= 0.8 ? "below" : "usual",
        title: `${fmtTimes(m)} the usual reach · ${posts(slot.sample)} · ${CONFIDENCE[slot.confidence].label}`,
    };
}

function SlotGrid({ slots, hours, label }: { slots: Slot[]; hours: number; label: string }) {
    const blocks = Array.from({ length: 24 / hours }, (_, i) => i * hours);
    return (
        <div className="tbl-wrap">
            <table className="sa-slots" aria-label={label}>
                <thead>
                    <tr><th />{blocks.map((h) => <th key={h} scope="col">{String(h).padStart(2, "0")}</th>)}</tr>
                </thead>
                <tbody>
                    {WEEKDAYS.map((day) => (
                        <tr key={day}>
                            <th scope="row">{WEEKDAY_NAME[day].slice(0, 3)}</th>
                            {blocks.map((h) => {
                                const cell = cellOf(slots.find((s) => s.weekday === day && s.hour === h));
                                return <td key={h} className={cx(cell.className)} title={`${WEEKDAY_NAME[day]}, ${fmtHours(h, hours)}: ${cell.title}`}>{cell.text}</td>;
                            })}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
