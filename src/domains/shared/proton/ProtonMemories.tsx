import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import { loadFailed } from "@/api/queryState";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { P } from "@/app/permissions/codes";
import { usePermissions } from "@/app/permissions/usePermissions";
import { useClearMemoryFile, useForgetMemory, useForgetMemoryNote, useProtonMemories, useProtonMemoryFile } from "./protonApi";

/**
 * What Proton remembers for the person between chats. First what they asked it to, in their own words, each with
 * Forget ("Remember this" under a message they typed). Then, for people Proton keeps a memory file for, the notes it
 * took by itself from what they told it: each can be deleted, or all of them.
 */
export default function ProtonMemories({ onBack }: { onBack: () => void }) {
    const memories = useProtonMemories();
    const forget = useForgetMemory();

    return (
        <div className="proton-memories">
            <div className="proton-memories-head">
                <b>What I remember</b>
                <button className="btn btn-sm btn-quiet" onClick={onBack}>Back to the chat</button>
            </div>
            <p className="muted">Things you asked me to remember, in your words. I use them only for how I answer you.</p>
            {loadFailed(memories) ? <LoadError error={memories.error} retry={() => memories.refetch()} what="what I remember" />
                : !memories.data ? <SkeletonLines lines={3} />
                : memories.data.length === 0 ? <p className="muted">Nothing yet. Under a message you sent me, choose "Remember this".</p>
                : (
                    <ul className="proton-memory-list">
                        {memories.data.map((m) => (
                            <li key={m.id}>
                                <span dir="auto">{m.text}</span>
                                <button className="btn btn-sm btn-quiet" disabled={forget.isPending} onClick={() => forget.mutate(m.id)}
                                    aria-label={`Forget "${m.text}"`}>
                                    Forget
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            {forget.error && <p className="err" role="alert"><ErrorMessage error={forget.error} /></p>}
            {usePermissions().has(P.PROTON_MEMORY_USE) && <MemoryFile />}
        </div>
    );
}

/** The notes Proton took by itself, and how full its file for the person is. */
function MemoryFile() {
    const file = useProtonMemoryFile(true);
    const forget = useForgetMemoryNote();
    const clear = useClearMemoryFile();
    const busy = forget.isPending || clear.isPending;

    return (
        <section className="proton-memory-file" aria-label="What I noted about you">
            <div className="proton-memories-head">
                <b>What I noted about you</b>
                {file.data && file.data.notes.length > 0 && (
                    <button className="btn btn-sm btn-quiet" disabled={busy} onClick={() => clear.mutate()}>Forget all</button>
                )}
            </div>
            <p className="muted">
                Notes I take by myself from what you tell me, to help in later chats. I say so each time I save one.
                {file.data && ` ${file.data.notes.length} of ${file.data.maxNotes} notes.`}
                {file.data && !file.data.enabled && " Switched off for now: I neither read nor add to them."}
            </p>
            {loadFailed(file) ? <LoadError error={file.error} retry={() => file.refetch()} what="what I noted about you" />
                : !file.data ? <SkeletonLines lines={3} />
                : file.data.notes.length === 0 ? <p className="muted">Nothing yet.</p>
                : (
                    <ul className="proton-memory-list">
                        {file.data.notes.map((note) => (
                            <li key={note.id}>
                                <span dir="auto">{note.text}</span>
                                <button className="btn btn-sm btn-quiet" disabled={busy} onClick={() => forget.mutate(note.id)}
                                    aria-label={`Forget the note "${note.text}"`}>
                                    Forget
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            {(forget.error ?? clear.error) && <p className="err" role="alert"><ErrorMessage error={forget.error ?? clear.error} /></p>}
        </section>
    );
}
