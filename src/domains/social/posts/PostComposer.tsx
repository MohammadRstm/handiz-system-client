import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { toApiError } from "@/api/errors";
import { loadFailed } from "@/api/queryState";
import { P } from "@/app/permissions/codes";
import { usePermissions } from "@/app/permissions/usePermissions";
import { Banner } from "@/shared/components/Data/Bits";
import Panel, { PageHead } from "@/shared/components/Data/Panel";
import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { toast } from "@/shared/components/Feedback/toast";
import AutoGrowTextarea from "@/shared/components/Forms/AutoGrowTextarea";
import CharCount from "@/shared/components/Forms/CharCount";
import { FieldError } from "@/shared/components/Forms/Field";
import { useFormErrors } from "@/shared/hooks/useFormErrors";
import Icon from "@/shared/icons/Icon";
import { useCampaign } from "../campaigns/campaignsApi";
import AiLabelField from "./AiLabelField";
import CampaignField from "./CampaignField";
import ClosingLineButton from "./ClosingLineButton";
import PicturePicker from "./PicturePicker";
import PictureStrip from "./PictureStrip";
import PostActions from "./PostActions";
import PostChecks from "./PostChecks";
import PostOutcome from "./PostOutcome";
import PostPreview from "./PostPreview";
import PostStatusLine from "./PostStatusLine";
import TargetPicker from "./TargetPicker";
import { shapesOf, type Shape } from "./editor/editorRules";
import PictureEditor from "./editor/PictureEditor";
import UndoEditWindow from "./editor/UndoEditWindow";
import VideoCutWindow from "./video/VideoCutWindow";
import { POST_STATUS, bodyOf, draftOf, emptyDraft, sameDraft, type Draft, type DraftPicture } from "./postRules";
import { goesToInstagram, usePost, usePostOptions, useSavePost, type SocialPost, type SocialPostOptions } from "./postsApi";
import type { SocialAsset } from "../library/libraryApi";
import { useSocialSettings } from "../socialApi";
import { companyToday } from "@/shared/format/time";

const MAX_TIMER_MS = 2 ** 31 - 1;

/** The parts of a post the API names when it refuses one. */
const FIELDS = ["caption", "pillar", "media", "targets"];

/** Writing a post: a new one, or a draft or failed post being changed (social:manage). */
export default function PostComposer({ post }: { post: SocialPost | null }) {
    const options = usePostOptions();
    if (loadFailed(options)) return <div className="page"><LoadError error={options.error} retry={() => options.refetch()} what="what a post can go to" /></div>;
    if (!options.data) return <div className="page" aria-busy="true"><SkeletonLines lines={8} /></div>;
    return <ComposerForm post={post} options={options.data} />;
}

function ComposerForm({ post, options }: { post: SocialPost | null; options: SocialPostOptions }) {
    const { limits } = options;
    const navigate = useNavigate();
    // the calendar's "+" names a day: it is where the time of the first window starts, and it goes with the post to its own address
    const [params] = useSearchParams();
    const chosen = params.get("day");
    const startDay = chosen && /^\d{4}-\d{2}-\d{2}$/.test(chosen) && chosen >= companyToday() ? chosen : null;
    // a campaign's "New post in this campaign" names it: a new post starts in it
    const named = Number(params.get("campaign"));
    const [campaignId, setCampaignId] = useState<number | null>(() => (!post && Number.isInteger(named) && named > 0 ? named : null));
    // the campaign's other posts fill the phone's feed under this one
    const campaign = useCampaign(post?.campaign?.id ?? campaignId);
    const campaignPosts = (campaign.data?.posts ?? []).filter((p) => p.id !== post?.id);
    const canSend = usePermissions().has(P.SOCIAL_PUBLISH);
    const save = useSavePost(post?.id ?? null);
    const live = usePost(post?.id ?? null);
    const errors = useFormErrors();
    const [draft, setDraft] = useState<Draft>(() => (post ? draftOf(post) : emptyDraft));
    // what was last saved, as the form had it: the form is dirty when it differs
    const [baseline, setBaseline] = useState<Draft>(draft);
    const [picking, setPicking] = useState(false);
    const [held, setHeld] = useState(false);
    const [editing, setEditing] = useState<{ assetId: number; shape: Shape } | null>(null);
    const [undoing, setUndoing] = useState<{ assetId: number; shape: Shape } | null>(null);
    const [cutting, setCutting] = useState<number | null>(null);
    const closingLine = useSocialSettings().data?.captionSignOff;
    const checks = useRef<HTMLDivElement>(null);
    const dirty = !sameDraft(draft, baseline);

    // thumbnail links are short-lived: the post is asked again when they have run out, or when a picture fails to load, once
    const expires = post?.linksExpireAt;
    const retried = useRef<string | undefined>(undefined);
    const reload = useEffectEvent(() => { void live.refetch(); });
    useEffect(() => {
        if (!expires) return;
        const timer = setTimeout(reload, Math.min(MAX_TIMER_MS, Math.max(0, new Date(expires).getTime() - Date.now())));
        return () => clearTimeout(timer);
    }, [expires]);
    const imageFailed = () => {
        if (retried.current === expires) return;
        retried.current = expires;
        void live.refetch();
    };
    const thumbnailOf = (p: DraftPicture) => post?.media.find((m) => m.assetId === p.assetId)?.thumbnailUrl ?? p.thumbnailUrl;

    // the API's own refusal, by the part of the post it is about
    const refused = save.error != null ? toApiError(save.error).fieldErrors : {};
    const refusedFor = (field: string) => refused[field] ?? Object.entries(refused).find(([k]) => k.startsWith(`${field}[`) || k.startsWith(`${field}.`))?.[1];
    const unplaced = save.error != null && Object.keys(refused).every((k) => !FIELDS.includes(k.split(/[.[]/)[0]));

    const pillarLong = draft.pillar.trim().length > limits.pillar;
    const altLong = draft.pictures.some((p) => p.altText.length > limits.altText);

    // an edit takes the API's refusal off the screen: it was about what was sent before
    const edit = (change: Partial<Draft>) => {
        setDraft((d) => ({ ...d, ...change }));
        setHeld(false);
        if (save.error) save.reset();
    };

    function add(assets: SocialAsset[]) {
        const pictures: DraftPicture[] = assets.map((a) => ({ assetId: a.id, name: a.name, kind: a.kind, durationSeconds: a.durationSeconds, width: a.width, height: a.height, thumbnailUrl: a.thumbnailUrl, altText: "" }));
        edit({ pictures: [...draft.pictures, ...pictures] });
        setPicking(false);
    }

    /** Saves the post as it is on the form: a new one, or the whole post again. The saved post, or nothing when it was refused. */
    async function submit(): Promise<SocialPost | null> {
        if (pillarLong || altLong) {
            errors.tried();
            return null;
        }
        const sent = draft;
        try {
            // only a new post names its campaign in its body: a saved post's campaign is changed by its own call
            const saved = await save.mutateAsync(post || campaignId == null ? bodyOf(sent) : { ...bodyOf(sent), campaignId });
            setBaseline(sent);
            // someone who doesn't publish takes a scheduled post back to approval by changing it
            const waits = post?.status === "scheduled" && saved.status === "awaiting_approval";
            toast({ text: waits ? "Saved. It waits for approval again." : saved.status === "draft" ? "Draft saved" : "Saved", icon: "checkCircle" });
            // a first save gives the post its own address; the page there starts from what was just saved
            if (!post) navigate(`/social/posts/${saved.id}${startDay ? `?day=${startDay}` : ""}`, { replace: true });
            return saved;
        } catch {
            // the refusal is shown by its fields
            return null;
        }
    }

    /** What sending, scheduling or publishing starts from: the post as saved, after saving the form if it has changes. */
    const prepare = async () => (post && !dirty ? post : await submit());

    // the API's checks decide: with a problem it doesn't go out, and the problems are shown
    function holdBack() {
        setHeld(true);
        checks.current?.scrollIntoView?.({ block: "center" });
        checks.current?.focus();
    }

    const editMedia = editing && post?.media.find((m) => m.assetId === editing.assetId);
    const undoMedia = undoing && post?.media.find((m) => m.assetId === undoing.assetId);
    const cutMedia = cutting != null ? post?.media.find((m) => m.assetId === cutting && m.kind === "video") : null;

    return (
        <div className="page">
            <PageHead title={post ? "Edit post" : "New post"}
                crumbs={<><Link to="/social/posts">Posts</Link><Icon name="chevronRight" /><span>{post ? "Post" : "New post"}</span></>}
                sub={post ? <span className={POST_STATUS[post.status].badge}><Icon name={POST_STATUS[post.status].icon} />{POST_STATUS[post.status].label}</span> : "Write it, check how it looks, then save it as a draft."} />
            {!options.configured && (
                <div className="pc-note"><Banner tone="hold" icon="alert">Social media isn't connected yet, so posts can be written but not sent.</Banner></div>
            )}
            {post && <PostStatusLine post={post} />}
            {post?.status === "failed" && <div className="pc-note"><PostOutcome post={post} canPublish={canSend} /></div>}
            <div className="post-edit">
                <Panel title="The post"
                    foot={
                        post ? (
                            <PostActions post={post} prepare={prepare} onHeld={holdBack} startDay={startDay}
                                onDeleted={() => navigate("/social/posts", { replace: true })}
                                note={<>{dirty ? "Unsaved changes" : null}{!canSend && <span> Someone who publishes sends this out.</span>}</>}>
                                <button type="button" className="btn" disabled={save.isPending} onClick={() => void submit()}>{post.status === "draft" || post.status === "failed" ? "Save draft" : "Save changes"}</button>
                            </PostActions>
                        ) : (
                            <>
                                <span className="grow">{dirty ? "Unsaved changes" : null}</span>
                                {!canSend && <span>Someone who publishes sends this out.</span>}
                                <button type="button" className="btn" disabled={save.isPending} onClick={() => void submit()}>Save draft</button>
                            </>
                        )
                    }>
                    <div className="post-form">
                        <div className="field">
                            <label className="label" htmlFor="post-caption">Text</label>
                            <AutoGrowTextarea id="post-caption" className="textarea" minRows={5} maxRows={16} value={draft.caption} placeholder="What the post says"
                                onChange={(e) => edit({ caption: e.target.value })} />
                            <div className="char-count">{draft.caption.length.toLocaleString("en-US")} characters</div>
                            <ClosingLineButton line={closingLine} text={draft.caption} onChange={(caption) => edit({ caption })} />
                            <FieldError message={refusedFor("caption")} />
                        </div>

                        <CampaignField post={post} value={campaignId} onChange={setCampaignId} />

                        <div className="field">
                            <label className="label" htmlFor="post-pillar">Kind of content</label>
                            <input id="post-pillar" className="input" list="post-pillars" value={draft.pillar} autoComplete="off" placeholder="Optional, e.g. Projects"
                                onChange={(e) => edit({ pillar: e.target.value })} onBlur={errors.touch("pillar")} />
                            <datalist id="post-pillars">{options.pillars.map((p) => <option key={p} value={p} />)}</datalist>
                            <CharCount length={draft.pillar.length} max={limits.pillar} />
                            <FieldError message={errors.show("pillar", pillarLong && `The kind of content can be at most ${limits.pillar} characters.`) ?? refusedFor("pillar")} />
                        </div>

                        <div className="field">
                            <div className="row">
                                <span className="label grow">Pictures and videos</span>
                                <span className="muted">{draft.pictures.length} / {limits.pictures}</span>
                                <button type="button" className="btn btn-sm" disabled={draft.pictures.length >= limits.pictures} onClick={() => setPicking(true)}><Icon name="plus" />Add pictures</button>
                            </div>
                            <PictureStrip pictures={draft.pictures} thumbnailOf={thumbnailOf} altMax={limits.altText}
                                onChange={(pictures) => edit({ pictures })} onImageFailed={imageFailed}
                                saved={post} shapes={shapesOf(draft)} onEdit={(assetId, shape) => setEditing({ assetId, shape })} onUndoEdit={(assetId, shape) => setUndoing({ assetId, shape })} onCut={setCutting} />
                            <FieldError message={refusedFor("media")} />
                        </div>

                        <div className="field">
                            <span className="label">Where it goes</span>
                            <TargetPicker accounts={options.accounts} limits={limits} targets={draft.targets} error={refusedFor("targets")} closingLine={closingLine}
                                onChange={(targets) => edit({ targets })} />
                        </div>

                        {post && goesToInstagram(post) && <AiLabelField post={post} canChange={post.canEdit} />}
                        {save.error != null && unplaced && <div className="err" role="alert"><Icon name="alert" /><ErrorMessage error={save.error} /></div>}
                        {held && post && post.problems.length > 0 && (
                            <div className="err" role="alert"><Icon name="alert" />It can't go out yet. The problems are listed under "Before this can go out".</div>
                        )}
                    </div>
                </Panel>
                <div className="post-side">
                    <Panel spot="post_preview" title="Preview">
                        <PostPreview draft={draft} accounts={options.accounts} limits={limits} saved={post} thumbnailOf={thumbnailOf} others={campaignPosts} />
                    </Panel>
                    <Panel spot="post_checks" title="Checks">
                        <PostChecks ref={checks} problems={post?.problems ?? null} warnings={post?.warnings ?? []} stale={dirty} />
                    </Panel>
                </div>
            </div>
            {post && editing && editMedia && <PictureEditor post={post} media={editMedia} shape={editing.shape} onClose={() => setEditing(null)} />}
            {post && undoing && undoMedia && <UndoEditWindow post={post} mediaId={undoMedia.id} name={undoMedia.name} shape={undoing.shape} onClose={() => setUndoing(null)} />}
            {post?.canEdit && cutting != null && cutMedia && <VideoCutWindow post={post} media={cutMedia} limits={limits} onClose={() => setCutting(null)} />}
            {picking && <PicturePicker taken={draft.pictures.map((p) => p.assetId)} max={limits.pictures} onAdd={add} onClose={() => setPicking(false)} />}
        </div>
    );
}
