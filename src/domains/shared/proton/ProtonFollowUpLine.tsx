import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import { followUpDue, followUpKind } from "./followUpWords";
import { useCloseCommitment, type ProtonCommitmentChange } from "./protonApi";

const HEADS: Record<ProtonCommitmentChange["kind"], string> = {
    kept: "Keeping track",
    changed: "Changed",
    done: "Marked done",
    dropped: "Dropped",
};

/**
 * Under an answer: what Proton started keeping track of for the person while it wrote it, or changed or closed, so
 * nothing is tracked for them unseen. One it just started can be dropped here.
 */
export default function ProtonFollowUpLine({ change }: { change: ProtonCommitmentChange }) {
    const close = useCloseCommitment();
    const { commitment } = change;
    const due = followUpDue(commitment);
    const open = change.kind === "kept" || change.kind === "changed";

    return (
        <div className="proton-memory-line" role="status">
            <span>
                <b>{HEADS[change.kind]}</b>{" "}
                <span className="muted">{followUpKind(commitment.kind)}:</span>{" "}
                <span dir="auto">{commitment.text}</span>
                {due && open && <span className="muted"> · {due}</span>}
            </span>
            {change.kind === "kept" && (close.isSuccess
                ? <span className="muted">Dropped.</span>
                : (
                    <button className="btn btn-quiet btn-sm" disabled={close.isPending} onClick={() => close.mutate({ id: commitment.id, done: false })}
                        aria-label={`Stop keeping track of "${commitment.text}"`}>
                        Undo
                    </button>
                ))}
            {close.error && <span className="err" role="alert"><ErrorMessage error={close.error} /></span>}
        </div>
    );
}
