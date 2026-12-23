import { useRef, useState, type ReactNode } from "react";
import { errorMessage, toApiError } from "@/api/errors";
import { loadFailed } from "@/api/queryState";
import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { toast } from "@/shared/components/Feedback/toast";
import AutoGrowTextarea from "@/shared/components/Forms/AutoGrowTextarea";
import CharCount from "@/shared/components/Forms/CharCount";
import { FieldError } from "@/shared/components/Forms/Field";
import Modal from "@/shared/components/Overlays/Modal";
import { useFormErrors } from "@/shared/hooks/useFormErrors";
import { fmtBytes } from "@/shared/format/bytes";
import { fmtClock } from "@/shared/format/clock";
import { fmtDateY } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import {
    ASSET_LIMITS, getAssetLink, saveLink, useDeleteSocialAsset, useSocialAsset, useUpdateSocialAsset,
    type SocialAssetDetail,
} from "./libraryApi";
import MakeWindow from "./MakeWindow";
import { madeFromWords } from "./makeWords";

type Props = {
    id: number;
    /** Holds social:manage: may change the name, note and credit, and delete the picture. */
    canManage: boolean;
    /** Higgsfield is set up and the caller may ask it to make something from a picture. */
    canMake: boolean;
    /** Open the Make window at once (Proton's link): only where its button would show. */
    startMaking?: boolean;
    onClose: () => void;
};

/**
 * A picture or video of the library, opened from its link (?item=): the larger working copy (a video plays), what is
 * known about it, its name, note and credit, and downloads. Someone who manages social media changes and deletes it.
 */
export default function AssetWindow({ id, canManage, canMake, startMaking = false, onClose }: Props) {
    const query = useSocialAsset(id);
    const detail = query.data;
    // the working copy's link may have run out: it is asked for again, once
    const retried = useRef(false);
    const previewFailed = () => {
        if (retried.current) return;
        retried.current = true;
        void query.refetch();
    };

    if (detail) return <Details detail={detail} canManage={canManage} canMake={canMake} startMaking={startMaking} onPreviewFailed={previewFailed} onClose={onClose} />;
    return (
        <Modal title="Library item" size="lg" onClose={onClose}>
            {loadFailed(query) ? <LoadError error={query.error} retry={() => query.refetch()} what="this item" /> : <SkeletonLines lines={6} />}
        </Modal>
    );
}

function Details({ detail, canManage, canMake, startMaking, onPreviewFailed, onClose }: { detail: SocialAssetDetail; canManage: boolean; canMake: boolean; startMaking: boolean; onPreviewFailed: () => void; onClose: () => void }) {
    const { asset } = detail;
    const video = asset.kind === "video";
    const noun = video ? "video" : "picture";
    const save = useUpdateSocialAsset(asset.id);
    const errors = useFormErrors();
    const [name, setName] = useState(asset.name);
    const [note, setNote] = useState(asset.note ?? "");
    const [credit, setCredit] = useState(asset.credit ?? "");
    const [deleting, setDeleting] = useState(false);
    const [downloading, setDownloading] = useState(false);
    const [making, setMaking] = useState(false);
    // Higgsfield makes from a ready picture, never from a video
    const makeable = canMake && !video && asset.status === "ready";
    // asked for by link: shown while it is makeable, until it is closed once
    const [askedDone, setAskedDone] = useState(false);
    const showMake = making || (startMaking && makeable && !askedDone);

    const trimmed = name.trim();
    const problems = {
        name: trimmed === "" ? `Enter a name for the ${noun}.` : trimmed.length > ASSET_LIMITS.name ? `The name can be at most ${ASSET_LIMITS.name} characters.` : undefined,
        note: note.length > ASSET_LIMITS.note ? `The note can be at most ${ASSET_LIMITS.note} characters.` : undefined,
        credit: credit.length > ASSET_LIMITS.credit ? `The credit can be at most ${ASSET_LIMITS.credit} characters.` : undefined,
    };
    // the API's own refusal, when it says something the form didn't
    const refused = save.error != null ? toApiError(save.error).fieldErrors : {};
    const shown = (field: "name" | "note" | "credit") => errors.show(field, problems[field]) ?? refused[field];
    // an edit takes the API's refusal off the screen: it was about what was sent before
    const clear = () => { if (save.error) save.reset(); };

    function submit() {
        if (problems.name || problems.note || problems.credit) return errors.tried();
        save.mutate({ name: trimmed, note: note.trim(), credit: credit.trim() }, {
            onSuccess: () => toast({ text: video ? "Video saved" : "Picture saved", sub: trimmed, icon: "checkCircle" }),
        });
    }

    async function download(original: boolean) {
        setDownloading(true);
        try {
            const { url } = await getAssetLink(asset.id, original);
            saveLink(url, asset.name);
        } catch (error) {
            toast({ text: `The ${noun} wasn't downloaded`, sub: errorMessage(error), icon: "alert" });
        } finally {
            setDownloading(false);
        }
    }

    const foot = canManage && (
        <>
            <button type="button" className="btn btn-danger" disabled={asset.inUse} onClick={() => setDeleting(true)}><Icon name="trash" />Delete</button>
            {asset.inUse && <span className="muted">It is in a post that hasn't gone out. Take it out of the post first.</span>}
            <span className="grow" />
            <button type="button" className="btn btn-primary" disabled={save.isPending} onClick={submit}>Save</button>
        </>
    );

    return (
        <Modal title={asset.name} size="lg" onClose={onClose} foot={foot || undefined}>
            <div className="lib-view">
                <div className="lib-preview">
                    {detail.workingUrl
                        ? video
                            ? <video controls preload="metadata" poster={asset.thumbnailUrl ?? undefined} src={detail.workingUrl} aria-label={asset.name} onError={onPreviewFailed} />
                            : <img src={detail.workingUrl} alt={asset.name} onError={onPreviewFailed} />
                        : <span className="muted">No preview is available.</span>}
                </div>
                <div className="lib-side">
                    <dl className="lib-facts">
                        {asset.madeFrom && <Fact label="Made with AI">{madeFromWords(asset.madeFrom)}</Fact>}
                        <Fact label="Added by">{asset.uploadedBy?.name ?? "-"}</Fact>
                        <Fact label="Added">{fmtDateY(asset.createdAt)}</Fact>
                        {asset.width != null && asset.height != null && <Fact label="Size">{asset.width} × {asset.height} px</Fact>}
                        {video && asset.durationSeconds != null && <Fact label="Length">{fmtClock(asset.durationSeconds)}</Fact>}
                        <Fact label="File size">{fmtBytes(asset.originalBytes)}</Fact>
                        <Fact label="Original">{asset.hasOriginal ? "Kept" : "Not kept: only the working copy is"}</Fact>
                        <Fact label="Deleted on">{asset.inUse ? "In a post" : asset.deletesOn ? `${fmtDateY(asset.deletesOn)} unless used` : "-"}</Fact>
                    </dl>

                    {canManage ? (
                        <div className="lib-form">
                            <div className="field">
                                <label className="label required" htmlFor="lib-name">Name</label>
                                <input id="lib-name" className="input" value={name} autoComplete="off"
                                    onChange={(e) => { setName(e.target.value); clear(); }} onBlur={errors.touch("name")}
                                    onKeyDown={(e) => { if (e.key === "Enter") submit(); }} />
                                <FieldError message={shown("name")} />
                            </div>
                            <div className="field">
                                <label className="label" htmlFor="lib-note">Note</label>
                                <AutoGrowTextarea id="lib-note" className="textarea" minRows={2} maxRows={5} value={note} placeholder="Optional"
                                    onChange={(e) => { setNote(e.target.value); clear(); }} onBlur={errors.touch("note")} />
                                <CharCount length={note.length} max={ASSET_LIMITS.note} />
                                <FieldError message={shown("note")} />
                            </div>
                            <div className="field">
                                <label className="label" htmlFor="lib-credit">Credit</label>
                                <input id="lib-credit" className="input" value={credit} autoComplete="off" placeholder="Optional, e.g. the photographer"
                                    onChange={(e) => { setCredit(e.target.value); clear(); }} onBlur={errors.touch("credit")} />
                                <CharCount length={credit.length} max={ASSET_LIMITS.credit} />
                                <FieldError message={shown("credit")} />
                            </div>
                            {save.error != null && Object.keys(refused).length === 0 && <div className="err" role="alert"><Icon name="alert" /><ErrorMessage error={save.error} /></div>}
                        </div>
                    ) : (
                        <dl className="lib-facts">
                            <Fact label="Name">{asset.name}</Fact>
                            <Fact label="Note">{asset.note || "-"}</Fact>
                            <Fact label="Credit">{asset.credit || "-"}</Fact>
                        </dl>
                    )}

                    <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                        {makeable && <button type="button" className="btn btn-sm" onClick={() => setMaking(true)}><Icon name="palette" />Make with Higgsfield</button>}
                        <button type="button" className="btn btn-sm" disabled={downloading} onClick={() => void download(false)}><Icon name="download" />Download</button>
                        {asset.hasOriginal && (
                            <button type="button" className="btn btn-sm" disabled={downloading} onClick={() => void download(true)}><Icon name="download" />Download original</button>
                        )}
                    </div>
                </div>
            </div>
            {showMake && <MakeWindow source={asset} onClose={() => { setMaking(false); setAskedDone(true); }} />}
            {deleting && <DeleteWindow id={asset.id} name={asset.name} noun={noun} onClose={() => setDeleting(false)} onDeleted={onClose} />}
        </Modal>
    );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
    return <div className="lib-fact"><dt className="muted">{label}</dt><dd>{children}</dd></div>;
}

/** Asks before a picture is deleted for everyone. */
function DeleteWindow({ id, name, noun, onClose, onDeleted }: { id: number; name: string; noun: string; onClose: () => void; onDeleted: () => void }) {
    const remove = useDeleteSocialAsset(id);

    async function submit() {
        try {
            await remove.mutateAsync();
            toast({ text: `${noun === "video" ? "Video" : "Picture"} deleted`, sub: name, icon: "trash" });
            onDeleted();
        } catch {
            // the answer is shown in the window
        }
    }

    return (
        <Modal title={`Delete ${name}?`} onClose={onClose}
            foot={
                <>
                    <div className="grow">{remove.error ? <span className="err" role="alert"><Icon name="alert" /><ErrorMessage error={remove.error} /></span> : null}</div>
                    <button type="button" className="btn" onClick={onClose}>Keep it</button>
                    <button type="button" className="btn btn-danger" disabled={remove.isPending} onClick={() => void submit()}>Delete</button>
                </>
            }>
            <p>The {noun}'s files go for everyone: its working copy, its thumbnail and its original, if one is kept. This can't be undone.</p>
        </Modal>
    );
}
