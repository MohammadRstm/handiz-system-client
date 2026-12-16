import { useState } from "react";
import { toApiError } from "@/api/errors";
import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import { toast } from "@/shared/components/Feedback/toast";
import AutoGrowTextarea from "@/shared/components/Forms/AutoGrowTextarea";
import CharCount from "@/shared/components/Forms/CharCount";
import { FieldError } from "@/shared/components/Forms/Field";
import Select from "@/shared/components/Forms/Select";
import Icon from "@/shared/icons/Icon";
import {
    PROMPT_LIMITS, useDeletePrompt, useSavedPrompts, useSavePrompt, useUpdatePrompt, type SocialGenerationKind,
} from "./libraryApi";

type Props = {
    kind: SocialGenerationKind;
    text: string;
    onText: (text: string) => void;
    /** Why the prompt can't be sent: missing, too long, or the API's refusal. */
    error?: string;
    onBlur: () => void;
};

/**
 * The person's own prompt for Higgsfield, in place of a preset: written here, or started from one someone saved for
 * this recipe. It is saved only when they choose to, under a name; saved prompts belong to everyone who makes media,
 * who can change or delete any of them. Hourline always adds the line that keeps the building.
 */
export default function OwnPrompt({ kind, text, onText, error, onBlur }: Props) {
    const saved = useSavedPrompts(kind);
    const [pickedId, setPickedId] = useState("");
    const picked = saved.data?.find((p) => String(p.id) === pickedId) ?? null;
    const [naming, setNaming] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const update = useUpdatePrompt();
    const remove = useDeletePrompt();
    const changed = picked != null && text.trim() !== picked.text;

    function pick(id: string) {
        setPickedId(id);
        setDeleting(false);
        const prompt = saved.data?.find((p) => String(p.id) === id);
        if (prompt) onText(prompt.text);
    }

    function saveChanges() {
        if (!picked) return;
        update.mutate({ id: picked.id, name: picked.name, text: text.trim() }, {
            onSuccess: (prompt) => toast({ text: `"${prompt.name}" saved`, icon: "checkCircle" }),
        });
    }

    function deletePicked() {
        if (!picked) return;
        remove.mutate(picked.id, {
            onSuccess: () => {
                toast({ text: `"${picked.name}" deleted`, sub: "Media already made from it keeps its prompt.", icon: "checkCircle" });
                setPickedId("");
                setDeleting(false);
            },
        });
    }

    return (
        <>
            {(saved.data?.length ?? 0) > 0 && (
                <div className="field">
                    <label className="label" htmlFor="make-saved">Start from a saved prompt</label>
                    <Select id="make-saved" value={pickedId} searchable searchPlaceholder="Search saved prompts"
                        options={saved.data!.map((p) => ({ value: String(p.id), label: p.name }))} onChange={pick} />
                </div>
            )}

            <div className="field">
                <label className="label required" htmlFor="make-prompt">Your prompt</label>
                <AutoGrowTextarea id="make-prompt" className="textarea" minRows={4} maxRows={10} value={text}
                    placeholder="What to make, e.g. a slow push-in towards the entrance, late afternoon light on the stone"
                    onChange={(e) => onText(e.target.value)} onBlur={onBlur} />
                <CharCount length={text.length} max={PROMPT_LIMITS.text} />
                <FieldError message={error} />
                <div className="muted">Hourline adds a line that keeps the building exactly as it is, and no people, text or logos.</div>
                <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                    {!naming && (
                        <button type="button" className="btn btn-sm" disabled={!text.trim() || text.length > PROMPT_LIMITS.text} onClick={() => setNaming(true)}>
                            <Icon name="plus" />Save to reuse
                        </button>
                    )}
                    {changed && (
                        <button type="button" className="btn btn-sm" disabled={update.isPending || !text.trim() || text.length > PROMPT_LIMITS.text} onClick={saveChanges}>
                            Save changes to "{picked.name}"
                        </button>
                    )}
                    {picked && !deleting && (
                        <button type="button" className="btn btn-sm btn-quiet" onClick={() => setDeleting(true)}>Delete "{picked.name}"</button>
                    )}
                </div>
                {update.error && <div className="err" role="alert"><Icon name="alert" /><ErrorMessage error={update.error} /></div>}
            </div>

            {deleting && picked && (
                <div className="err" role="alert">
                    <Icon name="alert" />
                    <span className="grow">Delete "{picked.name}" for everyone? Media already made from it keeps its prompt.</span>
                    <button type="button" className="btn btn-sm btn-danger" disabled={remove.isPending} onClick={deletePicked}>Delete</button>
                    <button type="button" className="btn btn-sm" onClick={() => setDeleting(false)}>Keep it</button>
                </div>
            )}
            {remove.error && <div className="err" role="alert"><Icon name="alert" /><ErrorMessage error={remove.error} /></div>}

            {naming && (
                <SaveAs kind={kind} text={text.trim()}
                    onSaved={(id) => { setNaming(false); setPickedId(String(id)); }}
                    onCancel={() => setNaming(false)} />
            )}
        </>
    );
}

/** Names the prompt and saves it, for anyone who makes media to pick again. */
function SaveAs({ kind, text, onSaved, onCancel }: { kind: SocialGenerationKind; text: string; onSaved: (id: number) => void; onCancel: () => void }) {
    const [name, setName] = useState("");
    const [tried, setTried] = useState(false);
    const save = useSavePrompt();
    const missing = name.trim() === "" ? "Give the prompt a name." : name.length > PROMPT_LIMITS.name ? `The name can be at most ${PROMPT_LIMITS.name} characters.` : undefined;
    const refused = save.error != null ? toApiError(save.error) : null;
    // a name the recipe already has is the API's to say
    const taken = refused?.code === "social_prompt_name_taken" ? refused.message : refused?.fieldErrors.name;

    function submit() {
        setTried(true);
        if (missing) return;
        save.mutate({ kind, name: name.trim(), text }, {
            onSuccess: (prompt) => {
                toast({ text: `"${prompt.name}" saved`, sub: "Anyone who makes media can pick it again.", icon: "checkCircle" });
                onSaved(prompt.id);
            },
        });
    }

    return (
        <div className="field">
            <label className="label required" htmlFor="make-prompt-name">Name it</label>
            <div className="row" style={{ gap: 6 }}>
                <input id="make-prompt-name" className="input grow" value={name} autoComplete="off" placeholder="e.g. Slow rise to the roofline"
                    onChange={(e) => { setName(e.target.value); if (save.error) save.reset(); }}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } }} />
                <button type="button" className="btn btn-sm btn-primary" disabled={save.isPending} onClick={submit}>Save</button>
                <button type="button" className="btn btn-sm" onClick={onCancel}>Cancel</button>
            </div>
            <FieldError message={(tried ? missing : undefined) ?? taken} />
            {refused && !taken && <div className="err" role="alert"><Icon name="alert" /><ErrorMessage error={save.error} /></div>}
        </div>
    );
}
