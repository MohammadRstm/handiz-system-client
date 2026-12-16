import { useState } from "react";
import { toApiError } from "@/api/errors";
import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { toast } from "@/shared/components/Feedback/toast";
import AutoGrowTextarea from "@/shared/components/Forms/AutoGrowTextarea";
import CharCount from "@/shared/components/Forms/CharCount";
import { FieldError } from "@/shared/components/Forms/Field";
import { ChipGroup } from "@/shared/components/Forms/Filters";
import Select from "@/shared/components/Forms/Select";
import Modal from "@/shared/components/Overlays/Modal";
import { useFormErrors } from "@/shared/hooks/useFormErrors";
import Icon from "@/shared/icons/Icon";
import {
    GENERATION_NOTE_MAX, OWN_PROMPT, PROMPT_LIMITS, useGenerationEstimate, useMakeSocialMedia, useSocialAssets, useSocialGenerations,
    type SocialAsset, type SocialGenerationKind, type SocialGenerations,
} from "./libraryApi";
import { endsOnWords, KIND_WORDS, presetWord, usd } from "./makeWords";
import OwnPrompt from "./OwnPrompt";

type Props = {
    /** The library picture it is made from. */
    source: SocialAsset;
    onClose: () => void;
};

/**
 * Asks Higgsfield to make something from a library picture (social:manage): a short video, a move to a second picture,
 * another light or a room furnished, from a preset or from the person's own prompt. The price and the month's spending
 * show first; it is made in the background and lands in the library, and whoever asked is told.
 */
export default function MakeWindow({ source, onClose }: Props) {
    const generations = useSocialGenerations();
    if (generations.data) return <MakeForm source={source} options={generations.data} onClose={onClose} />;
    return (
        <Modal title="Make with Higgsfield" onClose={onClose}>
            {generations.error ? <ErrorMessage error={generations.error} /> : <SkeletonLines lines={5} />}
        </Modal>
    );
}

function MakeForm({ source, options, onClose }: { source: SocialAsset; options: SocialGenerations; onClose: () => void }) {
    const [kind, setKind] = useState<SocialGenerationKind>(options.kinds[0]?.kind ?? "animate");
    const recipe = options.kinds.find((k) => k.kind === kind)!;
    const [preset, setPreset] = useState(recipe.presets[0] ?? "");
    const [duration, setDuration] = useState(options.durations[0] ?? 5);
    const [secondId, setSecondId] = useState("");
    const [note, setNote] = useState("");
    const [prompt, setPrompt] = useState("");
    const own = preset === OWN_PROMPT;
    const estimate = useGenerationEstimate(kind, recipe.isVideo ? duration : null);
    const make = useMakeSocialMedia();
    const errors = useFormErrors();
    // a transition ends on another of the library's ready pictures
    const pictures = useSocialAssets({ search: "", source: "all", kind: "photo", page: 1, ready: true });
    const others = (pictures.data?.items ?? []).filter((a) => a.id !== source.id && a.kind === "photo");

    const problems = {
        secondAssetId: recipe.takesTwoPictures && secondId === "" ? "Pick the picture it ends on." : undefined,
        note: !own && note.length > GENERATION_NOTE_MAX ? `The note can be at most ${GENERATION_NOTE_MAX} characters.` : undefined,
        prompt: !own ? undefined
            : prompt.trim() === "" ? "Write your prompt."
                : prompt.length > PROMPT_LIMITS.text ? `Your prompt can be at most ${PROMPT_LIMITS.text.toLocaleString("en")} characters.` : undefined,
    };
    // the API's own refusal, by the part it is about
    const refused = make.error != null ? toApiError(make.error).fieldErrors : {};
    const unplaced = make.error != null && Object.keys(refused).length === 0;
    const clear = () => { if (make.error) make.reset(); };

    function choose(next: SocialGenerationKind) {
        const nextRecipe = options.kinds.find((k) => k.kind === next)!;
        setKind(next);
        setPreset(nextRecipe.presets[0] ?? "");
        clear();
    }

    const fits = estimate.data?.fits ?? true;

    function submit() {
        if (problems.secondAssetId || problems.note || problems.prompt) return errors.tried();
        make.mutate({
            kind,
            sourceAssetId: source.id,
            secondAssetId: recipe.takesTwoPictures ? Number(secondId) : null,
            preset,
            durationSeconds: recipe.isVideo ? duration : null,
            note: own ? null : note.trim() || null,
            prompt: own ? prompt.trim() : null,
        }, {
            onSuccess: () => {
                toast({ text: "Being made", sub: "It lands in the library in a few minutes. You'll be told when it's ready.", icon: "checkCircle" });
                onClose();
            },
        });
    }

    return (
        <Modal title="Make with Higgsfield" sub={`From ${source.name}`} onClose={onClose}
            foot={
                <>
                    <span className="grow" />
                    <button type="button" className="btn" onClick={onClose}>Cancel</button>
                    <button type="button" className="btn btn-primary" disabled={make.isPending || !fits || estimate.isError} onClick={submit}>
                        <Icon name="palette" />Make it
                    </button>
                </>
            }>
            <div className="lib-form">
                <div className="field">
                    <span className="label">What to make</span>
                    <ChipGroup value={kind} aria-label="What to make" options={options.kinds.map((k) => ({ value: k.kind, label: KIND_WORDS[k.kind].label }))} onChange={choose} />
                    <div className="muted">{KIND_WORDS[kind].hint}</div>
                </div>

                <div className="field">
                    <label className="label" htmlFor="make-preset">{recipe.isVideo ? "Camera" : kind === "stage" ? "Style" : "Light"}</label>
                    <Select id="make-preset" value={preset}
                        options={[...recipe.presets.map((p) => ({ value: p, label: presetWord(p) })), { value: OWN_PROMPT, label: "Your own prompt" }]}
                        onChange={(v) => { setPreset(v); clear(); }} />
                    <FieldError message={refused.preset} />
                </div>

                {recipe.isVideo && (
                    <div className="field">
                        <span className="label">Length</span>
                        <ChipGroup value={String(duration)} aria-label="Length" options={options.durations.map((d) => ({ value: String(d), label: `${d} seconds` }))}
                            onChange={(v) => { setDuration(Number(v)); clear(); }} />
                        <FieldError message={refused.durationSeconds} />
                    </div>
                )}

                {recipe.takesTwoPictures && (
                    <div className="field">
                        <label className="label required" htmlFor="make-second">The picture it ends on</label>
                        <Select id="make-second" value={secondId} searchable searchPlaceholder="Search pictures"
                            options={others.map((a) => ({ value: String(a.id), label: a.name }))}
                            onChange={(v) => { setSecondId(v); clear(); }} />
                        {endsOnWords(preset) && <div className="hint">{endsOnWords(preset)}</div>}
                        <FieldError message={errors.show("secondAssetId", problems.secondAssetId) ?? refused.secondAssetId} />
                    </div>
                )}

                {own ? (
                    <OwnPrompt kind={kind} text={prompt} onText={(t) => { setPrompt(t); clear(); }} onBlur={errors.touch("prompt")}
                        error={errors.show("prompt", problems.prompt) ?? refused.prompt} />
                ) : (
                <div className="field">
                    <label className="label" htmlFor="make-note">Note to Higgsfield</label>
                    <AutoGrowTextarea id="make-note" className="textarea" minRows={2} maxRows={5} value={note}
                        placeholder="Optional, e.g. the pool lights on"
                        onChange={(e) => { setNote(e.target.value); clear(); }} onBlur={errors.touch("note")} />
                    <CharCount length={note.length} max={GENERATION_NOTE_MAX} />
                    <FieldError message={errors.show("note", problems.note) ?? refused.note} />
                    <div className="muted">The building is always kept as it is: no people, text or logos are added.</div>
                </div>
                )}

                <Price estimate={estimate} />
                {unplaced && <div className="err" role="alert"><Icon name="alert" /><ErrorMessage error={make.error} /></div>}
            </div>
        </Modal>
    );
}

/** What it costs and how much of the month is spent, or why it can't be made now. */
function Price({ estimate }: { estimate: ReturnType<typeof useGenerationEstimate> }) {
    if (estimate.error) return <div className="err" role="alert"><Icon name="alert" /><ErrorMessage error={estimate.error} /></div>;
    const e = estimate.data;
    if (!e) return <SkeletonLines lines={1} />;
    const month = `${usd(e.month.usedUsd)} of ${usd(e.month.capUsd)} spent this month`;
    return e.fits
        ? <p className="muted" aria-label="Price">About {usd(e.usd)} · {month}</p>
        : <div className="err" role="alert"><Icon name="alert" />It costs about {usd(e.usd)}, which would pass this month's cap: {month}.</div>;
}
