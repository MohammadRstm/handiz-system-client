import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import { useForgetMemoryNote, type ProtonMemoryChange } from "./protonApi";

/**
 * Under an answer: what Proton saved to its memory of the person while it wrote it (or removed from it), so nothing
 * is kept about them unseen. A save can be taken back here.
 */
export default function ProtonMemoryLine({ change }: { change: ProtonMemoryChange }) {
    const forget = useForgetMemoryNote();
    const saved = change.kind === "saved";
    return (
        <div className="proton-memory-line" role="status">
            <span>
                <b>{saved ? "Saved to memory" : "Removed from memory"}</b>{" "}
                <span dir="auto">{change.text}</span>
                {change.replaced.map((old) => (
                    <span key={old} className="muted proton-memory-replaced">Instead of: <span dir="auto">{old}</span></span>
                ))}
            </span>
            {saved && (forget.isSuccess
                ? <span className="muted">Taken back.</span>
                : (
                    <button className="btn btn-quiet btn-sm" disabled={forget.isPending} onClick={() => forget.mutate(change.noteId)}
                        aria-label={`Take back "${change.text}"`}>
                        Undo
                    </button>
                ))}
            {forget.error && <span className="err" role="alert"><ErrorMessage error={forget.error} /></span>}
        </div>
    );
}
