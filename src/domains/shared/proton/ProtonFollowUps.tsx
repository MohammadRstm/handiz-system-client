import { loadFailed } from "@/api/queryState";
import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { cx } from "@/shared/utils/cx";
import { followUpDue, followUpKind, followUpWhen } from "./followUpWords";
import { useCancelScheduledChange, useCloseCommitment, useProtonFollowUps } from "./protonApi";

/**
 * What Proton keeps track of for the person (their promises, what they wait for, their reminders), each with Done
 * and Drop; then the changes they confirmed for a later time, each with Cancel. Only their own, soonest first.
 */
export default function ProtonFollowUps({ onBack }: { onBack: () => void }) {
    const followUps = useProtonFollowUps(true);
    const close = useCloseCommitment();
    const cancel = useCancelScheduledChange();
    const busy = close.isPending || cancel.isPending;

    return (
        <div className="proton-memories">
            <div className="proton-memories-head">
                <b>What I'm keeping track of</b>
                <button className="btn btn-sm btn-quiet" onClick={onBack}>Back to the chat</button>
            </div>
            <p className="muted">What you told me you promised, are waiting on, or want reminding of. I tell you when each is due.</p>
            {loadFailed(followUps) ? <LoadError error={followUps.error} retry={() => followUps.refetch()} what="what I'm keeping track of" />
                : !followUps.data ? <SkeletonLines lines={3} />
                : (
                    <>
                        {followUps.data.commitments.length === 0 ? (
                            <p className="muted">Nothing yet. Tell me "remind me tomorrow at 10 to…" or "I'm waiting on…".</p>
                        ) : (
                            <ul className="proton-memory-list">
                                {followUps.data.commitments.map((c) => {
                                    const due = followUpDue(c);
                                    const about = c.project?.name ?? c.client?.name ?? c.person?.name;
                                    return (
                                        <li key={c.id} className={cx(c.overdue && "proton-follow-up-late")}>
                                            <span>
                                                <span className="muted">{followUpKind(c.kind)}:</span> <span dir="auto">{c.text}</span>
                                                {(due || about) && <span className="muted proton-memory-replaced">{[due, about].filter(Boolean).join(" · ")}</span>}
                                            </span>
                                            <span className="proton-follow-up-actions">
                                                <button className="btn btn-sm btn-quiet" disabled={busy} onClick={() => close.mutate({ id: c.id, done: true })}
                                                    aria-label={`Mark "${c.text}" done`}>
                                                    Done
                                                </button>
                                                <button className="btn btn-sm btn-quiet" disabled={busy} onClick={() => close.mutate({ id: c.id, done: false })}
                                                    aria-label={`Drop "${c.text}"`}>
                                                    Drop
                                                </button>
                                            </span>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                        {followUps.data.scheduled.length > 0 && (
                            <section className="proton-memory-file" aria-label="Changes I'll make later">
                                <b>Changes I'll make later</b>
                                <p className="muted">You confirmed these for a later time. I'll make each then, as you, and tell you how it went.</p>
                                <ul className="proton-memory-list">
                                    {followUps.data.scheduled.map((change) => (
                                        <li key={change.id}>
                                            <span>
                                                <span dir="auto">{change.title}</span>
                                                <span className="muted proton-memory-replaced">{followUpWhen(change.runAt)}</span>
                                            </span>
                                            <button className="btn btn-sm btn-quiet" disabled={busy} onClick={() => cancel.mutate(change.id)}
                                                aria-label={`Cancel "${change.title}"`}>
                                                Cancel
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        )}
                    </>
                )}
            {(close.error ?? cancel.error) && <p className="err" role="alert"><ErrorMessage error={close.error ?? cancel.error} /></p>}
        </div>
    );
}
