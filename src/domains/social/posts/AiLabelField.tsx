import { useState } from "react";
import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import { toast } from "@/shared/components/Feedback/toast";
import Modal from "@/shared/components/Overlays/Modal";
import Icon from "@/shared/icons/Icon";
import { useSetAiLabel, type SocialPost } from "./postsApi";

type Props = {
    post: SocialPost;
    /** May change the label: the API allows it whenever the post may be changed (`canEdit`). */
    canChange: boolean;
};

/**
 * Instagram's "AI info" label on a post. It is on by itself while any of the post's pictures was made with AI; a person
 * can take it off (after a warning), put it on for a picture made with AI elsewhere, or leave it to the media again.
 */
export default function AiLabelField({ post, canChange }: Props) {
    const set = useSetAiLabel(post.id);
    const [removing, setRemoving] = useState(false);
    const label = post.aiLabel;
    const made = post.media.some((m) => m.madeFrom != null);

    async function change(on: boolean | null) {
        try {
            const saved = await set.mutateAsync(on);
            const waits = post.status === "scheduled" && saved.status === "awaiting_approval";
            toast({
                text: on === false ? "AI label taken off" : on ? "AI label added" : "AI label left to the pictures",
                sub: waits ? "It waits for approval again." : undefined,
                icon: "checkCircle",
            });
            setRemoving(false);
        } catch {
            // the answer is shown beside the label
        }
    }

    const said = label.automatic
        ? label.on ? "On, because a picture was made with AI." : "Off: nothing in it was made with AI."
        : `${label.on ? "Added" : "Taken off"}${label.setBy ? ` by ${label.setBy.name}` : ""}.`;

    return (
        <div className="field">
            <span className="label">AI label on Instagram</span>
            <div className="row wrap" style={{ gap: 8 }}>
                <span className={label.on ? "badge badge-new" : "badge"}>{label.on ? "AI info shown" : "No AI label"}</span>
                <span className="muted grow">{said}</span>
                {canChange && (
                    <>
                        {label.on
                            ? <button type="button" className="btn btn-sm" disabled={set.isPending} onClick={() => setRemoving(true)}>Remove label</button>
                            : <button type="button" className="btn btn-sm" disabled={set.isPending} onClick={() => void change(true)}>Add label</button>}
                        {!label.automatic && (
                            <button type="button" className="btn btn-sm" disabled={set.isPending} onClick={() => void change(null)}>Leave it to the pictures</button>
                        )}
                    </>
                )}
            </div>
            {!removing && set.error != null && <div className="err" role="alert"><Icon name="alert" /><ErrorMessage error={set.error} /></div>}
            {removing && (
                <Modal title="Remove the AI label?" onClose={() => setRemoving(false)}
                    foot={
                        <>
                            <div className="grow">{set.error ? <span className="err" role="alert"><Icon name="alert" /><ErrorMessage error={set.error} /></span> : null}</div>
                            <button type="button" className="btn" onClick={() => setRemoving(false)}>Keep it</button>
                            <button type="button" className="btn btn-danger" disabled={set.isPending} onClick={() => void change(false)}>Remove label</button>
                        </>
                    }>
                    {made
                        ? <p>A picture in this post was made with AI. Without the label, Instagram may stop recommending this post, and the whole profile if it happens often.</p>
                        : <p>Instagram expects a label on pictures made or changed with AI. Without it, it may stop recommending this post.</p>}
                </Modal>
            )}
        </div>
    );
}
