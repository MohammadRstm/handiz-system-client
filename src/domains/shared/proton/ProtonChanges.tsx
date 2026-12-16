import { Fragment, useState } from "react";
import { loadFailed } from "@/api/queryState";
import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { relTime } from "@/shared/format/time";
import ActionCard from "./ActionCard";
import { followUpWhen } from "./followUpWords";
import { useProtonChanges, useUndoChange, type ProtonChangeItem, type ProtonPendingAction } from "./protonApi";
import type { ActionState } from "./protonChat";

type UndoCard = { forId: string; action: ProtonPendingAction; conversationId: string };

/** One change, as its card showed it: what changed, from what to what, and when. */
function ChangeLine({ change: c }: { change: ProtonChangeItem }) {
    const when = c.status === "scheduled" ? (c.at ? `Runs ${followUpWhen(c.at)}` : "Scheduled") : c.at ? relTime(c.at) : null;
    return (
        <span>
            <span dir="auto">{c.title}</span>
            {c.changes.map((line) => (
                <span key={line.label} className="muted proton-memory-replaced">
                    {line.label}: {line.before != null && <><s>{line.before}</s>{" → "}</>}{line.after}
                </span>
            ))}
            {(when || c.who) && <span className="muted proton-memory-replaced">{[when, c.who].filter(Boolean).join(" · ")}</span>}
        </span>
    );
}

/**
 * What was changed through Proton for the person, each as its card showed it, newest first, with those confirmed for
 * later first. Undo asks the API for the card that puts a change back and shows it here to confirm: nothing changes
 * before that, and the API decides which changes have one.
 */
export default function ProtonChanges({ onBack }: { onBack: () => void }) {
    const changes = useProtonChanges();
    const undo = useUndoChange();
    const [card, setCard] = useState<UndoCard | null>(null);
    const [state, setState] = useState<ActionState>({ kind: "open" });

    const start = (id: string) => undo.mutate(id, {
        onSuccess: (r) => {
            setCard({ forId: id, action: r.card, conversationId: r.conversationId });
            setState({ kind: "open" });
        },
    });

    return (
        <div className="proton-memories">
            <div className="proton-memories-head">
                <b>What I changed</b>
                <button className="btn btn-sm btn-quiet" onClick={onBack}>Back to the chat</button>
            </div>
            <p className="muted">
                The changes you made through me in the last {changes.data?.days ?? 30} days, newest first. Undo shows the card that
                puts one back: nothing changes until you confirm it.
            </p>
            {loadFailed(changes) ? <LoadError error={changes.error} retry={() => changes.refetch()} what="what I changed" />
                : !changes.data ? <SkeletonLines lines={3} />
                : changes.data.items.length === 0 ? <p className="muted">Nothing yet. Changes you confirm on my cards show here.</p>
                : (
                    <ul className="proton-memory-list">
                        {changes.data.items.map((c) => (
                            <Fragment key={c.id}>
                                <li>
                                    <ChangeLine change={c} />
                                    {c.canUndo && (
                                        <button className="btn btn-sm btn-quiet" disabled={undo.isPending} onClick={() => start(c.id)}
                                            aria-label={`Undo "${c.title}"`}>
                                            Undo
                                        </button>
                                    )}
                                </li>
                                {card?.forId === c.id && (
                                    <li>
                                        <ActionCard action={card.action} conversationId={card.conversationId} state={state} replaced={false} onDecided={setState} />
                                    </li>
                                )}
                            </Fragment>
                        ))}
                    </ul>
                )}
            {undo.error && <p className="err" role="alert"><ErrorMessage error={undo.error} /></p>}
        </div>
    );
}
