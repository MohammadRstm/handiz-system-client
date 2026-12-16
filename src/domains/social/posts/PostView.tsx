import { Link, useNavigate } from "react-router";
import { P } from "@/app/permissions/codes";
import { usePermissions } from "@/app/permissions/usePermissions";
import Panel, { PageHead } from "@/shared/components/Data/Panel";
import { fmtDateY, fmtTime } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import PostBoosts from "../ads/PostBoosts";
import { boostable } from "../ads/adsApi";
import PostActions from "./PostActions";
import PostFigures from "./PostFigures";
import PostOutcome from "./PostOutcome";
import PostStatusLine from "./PostStatusLine";
import VideoMark from "../library/VideoMark";
import { madeFromWords } from "../library/makeWords";
import AiLabelField from "./AiLabelField";
import { Where } from "../PlatformLogo";
import { POST_STATUS } from "./postRules";
import { goesToInstagram, type SocialPost } from "./postsApi";

/**
 * A post that can't be changed here: it is scheduled, going out or out, or the caller can't write posts. Its text, its
 * pictures with their descriptions, and where it went. While it is going out the page asks again until it settles (usePost).
 */
export default function PostView({ post }: { post: SocialPost }) {
    const permissions = usePermissions();
    const canPublish = permissions.has(P.SOCIAL_PUBLISH);
    const showFigures = permissions.has(P.SOCIAL_ANALYTICS_VIEW) && (post.status === "published" || post.status === "partly_published");
    // boosting spends the company's money: only for social_ads:manage, and only once a post or reel went out on Facebook or Instagram
    const showBoosts = permissions.has(P.SOCIAL_ADS_MANAGE) && boostable(post.targets).length > 0;
    const navigate = useNavigate();
    const acts = post.canDelete || post.canWithdraw || post.canReturn || post.canSchedule || post.canSubmit || post.canPublish;
    const status = POST_STATUS[post.status];
    return (
        <div className="page">
            <PageHead title="Post"
                crumbs={<><Link to="/social/posts">Posts</Link><Icon name="chevronRight" /><span>Post</span></>}
                sub={
                    <span className="row wrap">
                        <span className={status.badge}><Icon name={status.icon} />{status.label}</span>
                        {post.createdBy && <span>{post.createdBy.name}</span>}
                        {post.byProton && <span className="badge">Proton</span>}
                        {post.campaign && <span>Campaign: <Link to={`/social/campaigns/${post.campaign.id}`}>{post.campaign.name}</Link></span>}
                        <span>Changed {fmtDateY(post.updatedAt)}, {fmtTime(post.updatedAt)}</span>
                    </span>
                } />
            <PostStatusLine post={post} />
            <div className="post-edit">
                <div>
                    <Panel title="The post" foot={acts ? <PostActions post={post} onDeleted={() => navigate("/social/posts", { replace: true })} /> : undefined}>
                        <div className="post-form">
                            {post.pillar && <div><span className="muted">Kind of content</span> <span className="badge badge-new">{post.pillar}</span></div>}
                            <p className="post-card-text">{post.caption.trim() ? post.caption : <span className="muted">No text</span>}</p>
                            {post.targets.some((t) => t.caption?.trim()) && (
                                <ul className="post-owns" aria-label="Text of its own">
                                    {post.targets.filter((t) => t.caption?.trim()).map((t) => (
                                        <li key={t.id}><strong><Where platform={t.platform} placement={t.placement} /></strong> on {t.accountName}: <span className="post-card-text">{t.caption}</span></li>
                                    ))}
                                </ul>
                            )}
                            {post.media.length > 0 && (
                                <ol className="post-pics" aria-label="Pictures, in the order they go out">
                                    {post.media.map((m, i) => (
                                        <li key={m.id} className="post-pic">
                                            <span className="lib-thumb post-pic-thumb">
                                                {m.thumbnailUrl ? <img src={m.thumbnailUrl} alt={m.altText ?? ""} /> : <Icon name="file" />}
                                                {m.kind === "video" && <VideoMark seconds={m.durationSeconds} />}
                                            </span>
                                            <div className="post-pic-body">
                                                <div className="post-pic-name">{i + 1}. {m.name}</div>
                                                {m.kind === "video" ? <div className="muted">Video, no description needed</div>
                                                    : m.altText ? <div>{m.altText}</div> : <div className="muted">No description</div>}
                                                {m.madeFrom && (
                                                    <div className="row" style={{ gap: 8 }}>
                                                        {m.madeFrom.sourceThumbnailUrl && <img src={m.madeFrom.sourceThumbnailUrl} alt="" width={40} height={40} style={{ objectFit: "cover", borderRadius: 4 }} />}
                                                        <span className="muted">Made with AI: {madeFromWords(m.madeFrom)}</span>
                                                    </div>
                                                )}
                                                {!m.available && <div className="err"><Icon name="alert" />Its files have left storage</div>}
                                            </div>
                                        </li>
                                    ))}
                                </ol>
                            )}
                            {goesToInstagram(post) && <AiLabelField post={post} canChange={post.canEdit} />}
                        </div>
                    </Panel>
                </div>
                <div className="post-side">
                    <PostOutcome post={post} canPublish={canPublish} />
                    {showFigures && <PostFigures postId={post.id} />}
                    {showBoosts && <PostBoosts post={post} />}
                </div>
            </div>
        </div>
    );
}
