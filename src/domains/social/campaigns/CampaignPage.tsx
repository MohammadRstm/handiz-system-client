import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { isStatus } from "@/api/errors";
import { MissingRecord } from "@/app/pages/NotFound";
import { P } from "@/app/permissions/codes";
import { usePermissions } from "@/app/permissions/usePermissions";
import Panel, { PageHead } from "@/shared/components/Data/Panel";
import Empty from "@/shared/components/Feedback/Empty";
import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { toast } from "@/shared/components/Feedback/toast";
import Modal from "@/shared/components/Overlays/Modal";
import { fmtDateY } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import { PostRow } from "../posts/PostsPage";
import { useAskedWindow } from "../useAskedWindow";
import { useLinksExpire } from "../useLinksExpire";
import PermissionLetterWindow from "../letter/PermissionLetterWindow";
import TaggedLinksWindow from "../links/TaggedLinksWindow";
import CampaignPicture from "./CampaignPicture";
import CampaignWindow from "./CampaignWindow";
import { aboutOf } from "./campaignRules";
import { useCampaign, useDeleteCampaign, useWithdrawCampaignPosts, type SocialCampaign } from "./campaignsApi";

/** A campaign: /social/campaigns/:id. Its brief, what it is about and its posts in the order they go out. */
export default function CampaignPage() {
    const { id } = useParams();
    const valid = Number.isInteger(Number(id)) && Number(id) > 0;
    const query = useCampaign(valid ? Number(id) : null);
    const imageFailed = useLinksExpire(query.data?.linksExpireAt, query.refetch);
    if (!valid || isStatus(query.error, 404)) return <MissingRecord title="Campaign not found" to="/social/campaigns" back="Back to the campaigns" />;
    if (query.isError && !query.data) return <div className="page"><LoadError error={query.error} retry={() => query.refetch()} what="the campaign" /></div>;
    if (!query.data) return <div className="page" aria-busy="true"><SkeletonLines lines={8} /></div>;
    return <Campaign campaign={query.data} onImageFailed={imageFailed} />;
}

function Campaign({ campaign, onImageFailed }: { campaign: SocialCampaign; onImageFailed: () => void }) {
    const navigate = useNavigate();
    const [editing, setEditing] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [letter, setLetter] = useState(false);
    const [movingBack, setMovingBack] = useState(false);
    const [linking, setLinking] = useState(false);
    const canLetter = usePermissions().has(P.SOCIAL_MANAGE);
    // ?edit=1 and ?links=1 (from Proton) open the same windows the buttons do
    const [askedEdit, clearEdit] = useAskedWindow("edit", campaign.canManage);
    const [askedLinks, clearLinks] = useAskedWindow("links", true);
    const about = aboutOf(campaign);
    const scheduled = campaign.posts.filter((post) => post.status === "scheduled").length;
    const byProton = campaign.posts.some((post) => post.scheduledWithNotice);

    return (
        <div className="page">
            <PageHead title={campaign.name}
                crumbs={<><Link to="/social/campaigns">Campaigns</Link><Icon name="chevronRight" /><span>Campaign</span></>}
                sub={
                    <span className="row wrap">
                        {about && <span>About {about}</span>}
                        {campaign.createdBy && <span>{campaign.createdBy.name}</span>}
                        {campaign.byProton && <span className="badge">Proton</span>}
                        <span>Started {fmtDateY(campaign.createdAt)}</span>
                    </span>
                }
                actions={(
                    <>
                        <button type="button" className="btn" onClick={() => setLinking(true)}><Icon name="external" />Link to the website</button>
                        {canLetter && scheduled > 0 && (
                            <button type="button" className="btn" onClick={() => setMovingBack(true)}>
                                <Icon name="edit" />{`Move ${scheduled === 1 ? "1 scheduled post" : `${scheduled} scheduled posts`} back to drafts`}
                            </button>
                        )}
                        {canLetter && <button type="button" className="btn" onClick={() => setLetter(true)}><Icon name="mail" />Permission letter</button>}
                        {campaign.canManage && <>
                        <button type="button" className="btn" onClick={() => setEditing(true)}><Icon name="edit" />Edit</button>
                        <button type="button" className="btn btn-danger" onClick={() => setDeleting(true)}><Icon name="trash" />Delete</button>
                        <Link className="btn btn-primary" to={`/social/posts/new?campaign=${campaign.id}`}><Icon name="plus" />New post in this campaign</Link>
                        </>}
                    </>
                )} />
            <Panel title="Brief" spot="campaign_brief">
                <div className="campaign-brief">
                    <CampaignPicture fileId={campaign.websiteProject?.pictureFileId} banner />
                    {campaign.brief?.trim() ? <p className="post-card-text">{campaign.brief}</p> : <p className="muted">No brief yet.</p>}
                </div>
            </Panel>
            <Panel title="Posts" sub={campaign.posts.length === 0 ? undefined : "In the order they go out; the ones with no time last."} spot="campaign_posts">
                {byProton && <p className="muted">Proton scheduled posts in this campaign without an approval. Anyone who manages social media can move them back to drafts.</p>}
                {campaign.posts.length > 0 ? (
                    <ul className="post-list" aria-label="Posts of this campaign">
                        {campaign.posts.map((post) => <PostRow key={post.id} post={post} onImageFailed={onImageFailed} />)}
                    </ul>
                ) : (
                    <Empty art="projects" title="No posts in this campaign yet"
                        text={campaign.canManage ? "Write one with New post in this campaign." : "Its posts will show here."} />
                )}
            </Panel>
            {letter && <PermissionLetterWindow project={campaign.websiteProject?.title ?? campaign.project?.title ?? ""} onClose={() => setLetter(false)} />}
            {(linking || askedLinks) && <TaggedLinksWindow campaignId={campaign.id} campaignName={campaign.name} onClose={() => { setLinking(false); clearLinks(); }} />}
            {movingBack && <MoveBackWindow campaign={campaign} count={scheduled} onClose={() => setMovingBack(false)} />}
            {(editing || askedEdit) && <CampaignWindow campaign={campaign} onClose={() => { setEditing(false); clearEdit(); }} />}
            {deleting && <DeleteCampaignWindow campaign={campaign} onClose={() => setDeleting(false)} onDeleted={() => navigate("/social/campaigns", { replace: true })} />}
        </div>
    );
}

/** Asks before a campaign's scheduled posts go back to drafts: they lose their time. */
function MoveBackWindow({ campaign, count, onClose }: { campaign: SocialCampaign; count: number; onClose: () => void }) {
    const withdraw = useWithdrawCampaignPosts(campaign.id);

    async function submit() {
        try {
            const { moved } = await withdraw.mutateAsync();
            toast({ text: moved === 1 ? "1 post back in drafts" : `${moved} posts back in drafts`, sub: campaign.name, icon: "edit" });
            onClose();
        } catch {
            // the answer is shown in the window
        }
    }

    return (
        <Modal title={count === 1 ? "Move 1 scheduled post back to drafts?" : `Move ${count} scheduled posts back to drafts?`} onClose={onClose}
            foot={
                <>
                    <div className="grow">{withdraw.error ? <span className="err" role="alert"><Icon name="alert" /><ErrorMessage error={withdraw.error} /></span> : null}</div>
                    <button type="button" className="btn" onClick={onClose}>Keep them scheduled</button>
                    <button type="button" className="btn btn-primary" disabled={withdraw.isPending} onClick={() => void submit()}>Move back to drafts</button>
                </>
            }>
            <p>They lose their time and become drafts again. Nothing is deleted.</p>
        </Modal>
    );
}

/** Asks before a campaign is removed; its posts stay. */
function DeleteCampaignWindow({ campaign, onClose, onDeleted }: { campaign: SocialCampaign; onClose: () => void; onDeleted: () => void }) {
    const remove = useDeleteCampaign(campaign.id);

    async function submit() {
        try {
            await remove.mutateAsync();
            toast({ text: "Campaign deleted", sub: campaign.name, icon: "trash" });
            onDeleted();
        } catch {
            // the answer is shown in the window
        }
    }

    return (
        <Modal title={`Delete ${campaign.name}?`} onClose={onClose}
            foot={
                <>
                    <div className="grow">{remove.error ? <span className="err" role="alert"><Icon name="alert" /><ErrorMessage error={remove.error} /></span> : null}</div>
                    <button type="button" className="btn" onClick={onClose}>Keep it</button>
                    <button type="button" className="btn btn-danger" disabled={remove.isPending} onClick={() => void submit()}>Delete</button>
                </>
            }>
            <p>Its posts stay, as posts of no campaign.</p>
        </Modal>
    );
}
