import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import { toast } from "@/shared/components/Feedback/toast";
import Panel from "@/shared/components/Data/Panel";
import { fmtDateY, fmtTime } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import { Where } from "../PlatformLogo";
import { PLATFORM_NAME, TARGET_STATUS, whereOf } from "./postRules";
import { isDue, useResolveTarget, useRetryPost, type SocialPost } from "./postsApi";

type Props = {
    post: SocialPost;
    /** Holds social:publish: may say what became of a place nobody could tell, and send the failed ones again. */
    canPublish: boolean;
};

/**
 * Where a post went, one line for each place: how it stands, when it went out, a link to it, and what went wrong in
 * the API's words. Whoever publishes sends the failed places again, and says what became of one nobody could tell.
 */
export default function PostOutcome({ post, canPublish }: Props) {
    const retry = useRetryPost(post.id);
    const resolve = useResolveTarget(post.id);
    const going = isDue(post);

    return (
        <Panel spot="post_outcome" title="Where it went" sub={going ? "This updates by itself while the post goes out." : undefined}>
            <ul className="post-targets" aria-label="Where it went">
                {post.targets.map((target) => {
                    const status = TARGET_STATUS[target.status];
                    const where = whereOf(target.platform, target.placement);
                    return (
                        <li key={target.id} className="post-target" role="group" aria-label={`${where} on ${target.accountName}`}>
                            <div className="row wrap">
                                <strong><Where platform={target.platform} placement={target.placement} /></strong>
                                <span className="muted">{target.accountName}</span>
                                <span className={status.badge}><Icon name={status.icon} />{status.label}</span>
                                {target.publishedAt && <span className="muted">{fmtDateY(target.publishedAt)}, {fmtTime(target.publishedAt)}</span>}
                                {target.permalink && (
                                    <a className="link" href={target.permalink} target="_blank" rel="noreferrer">View on {PLATFORM_NAME[target.platform]}</a>
                                )}
                            </div>
                            {target.errorMessage && <div className="err"><Icon name="alert" /><span>{target.errorMessage}</span></div>}
                            {target.status === "unknown" && canPublish && (
                                <div className="post-unknown">
                                    <p>Hourline couldn't tell whether this reached {PLATFORM_NAME[target.platform]}. Look at the {target.platform === "facebook" ? "Page" : "account"}, then say what you found.</p>
                                    <div className="row">
                                        <button type="button" className="btn btn-sm" disabled={resolve.isPending}
                                            onClick={() => resolve.mutate({ targetId: target.id, published: true }, { onSuccess: () => toast({ text: "Marked as published", sub: where, icon: "checkCircle" }) })}>
                                            It is there
                                        </button>
                                        <button type="button" className="btn btn-sm" disabled={resolve.isPending}
                                            onClick={() => resolve.mutate({ targetId: target.id, published: false }, { onSuccess: () => toast({ text: "Marked as not published", sub: where, icon: "checkCircle" }) })}>
                                            It isn't there
                                        </button>
                                    </div>
                                </div>
                            )}
                        </li>
                    );
                })}
            </ul>
            {resolve.error != null && <div className="err" role="alert"><Icon name="alert" /><ErrorMessage error={resolve.error} /></div>}
            {retry.error != null && <div className="err" role="alert"><Icon name="alert" /><ErrorMessage error={retry.error} /></div>}
            {post.canRetry && (
                <div className="post-retry">
                    <button type="button" className="btn btn-primary" disabled={retry.isPending}
                        onClick={() => retry.mutate(undefined, { onSuccess: () => toast({ text: "Sending the failed ones again", icon: "send" }) })}>
                        <Icon name="refresh" />{post.status === "failed" ? "Send again" : "Send the failed ones again"}
                    </button>
                </div>
            )}
        </Panel>
    );
}
