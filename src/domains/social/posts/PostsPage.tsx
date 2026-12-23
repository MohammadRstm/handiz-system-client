import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Link } from "react-router";
import { loadFailed } from "@/api/queryState";
import Pager from "@/shared/components/Data-Tables/Pager";
import Panel, { PageHead } from "@/shared/components/Data/Panel";
import Empty from "@/shared/components/Feedback/Empty";
import LoadError from "@/shared/components/Feedback/LoadError";
import Skeleton from "@/shared/components/Feedback/Skeleton";
import { ChipGroup, SearchInput } from "@/shared/components/Forms/Filters";
import useDebounce from "@/shared/hooks/useDebounce";
import { fmtDateY, fmtTime } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import PlatformChips from "../PlatformChips";
import { Where } from "../PlatformLogo";
import { POST_STATUS, TARGET_STATUS, type PlatformFilter } from "./postRules";
import { POSTS_PAGE_SIZE, useAwaitingCount, usePosts, type PostStatus, type SocialPostSummary } from "./postsApi";
import { rowProps } from "@/shared/utils/protonSpot";

type Filter = PostStatus | "all";

const FILTERS: { value: Filter; label: string }[] = [
    { value: "all", label: "All" },
    { value: "awaiting_approval", label: "Awaiting approval" },
    { value: "draft", label: "Drafts" },
    { value: "scheduled", label: "Scheduled" },
    { value: "published", label: "Published" },
    { value: "partly_published", label: "Partly published" },
    { value: "failed", label: "Failed" },
];

const MAX_TIMER_MS = 2 ** 31 - 1;

/** The date a row shows: when it went out, goes out or is asked to, otherwise when it was last changed. */
function dateOf(post: SocialPostSummary): string {
    if (post.status === "published" && post.publishedAt) return `Published ${fmtDateY(post.publishedAt)}, ${fmtTime(post.publishedAt)}`;
    if (post.status === "awaiting_approval" && post.scheduledAt) return `Asked for ${fmtDateY(post.scheduledAt)}, ${fmtTime(post.scheduledAt)}`;
    if (post.status === "scheduled" && post.scheduledAt) return `Scheduled for ${fmtDateY(post.scheduledAt)}, ${fmtTime(post.scheduledAt)}`;
    return `Changed ${fmtDateY(post.updatedAt)}`;
}

/**
 * The company's social media posts (any social media permission), the most recently changed first, one status at a time.
 * A card opens the post; whoever manages social media starts a new one.
 */
export default function PostsPage() {
    const [filter, setFilter] = useState<Filter>("all");
    const [page, setPage] = useState(1);
    const [typed, setTyped] = useState("");
    const [platform, setPlatform] = useState<PlatformFilter>("all");
    const search = useDebounce({ debounceTimeMs: 300, value: typed.trim() });
    const query = usePosts(filter, page, { search, platform });
    // whoever publishes is told how many wait, whatever the page is narrowed to
    const waiting = useAwaitingCount(query.data?.canPublish === true).data ?? 0;
    const top = useRef<HTMLDivElement>(null);
    const data = query.data;

    // thumbnail links are short-lived: the list is asked again when they have run out, or when a picture fails to load, once
    const expires = data?.linksExpireAt;
    const retried = useRef<string | undefined>(undefined);
    const reload = useEffectEvent(() => { void query.refetch(); });
    useEffect(() => {
        if (!expires) return;
        const timer = setTimeout(reload, Math.min(MAX_TIMER_MS, Math.max(0, new Date(expires).getTime() - Date.now())));
        return () => clearTimeout(timer);
    }, [expires]);
    const imageFailed = () => {
        if (retried.current === expires) return;
        retried.current = expires;
        void query.refetch();
    };

    return (
        <div className="page">
            <PageHead title="Posts" sub="What the company posts on Facebook and Instagram."
                actions={data?.canManage && <Link className="btn btn-primary" to="/social/posts/new"><Icon name="plus" />New post</Link>} />
            <div ref={top} />
            {loadFailed(query) ? <Panel><LoadError error={query.error} retry={() => query.refetch()} what="the posts" /></Panel>
                : !data ? <Loading />
                    : (
                        <Panel spot="posts_list">
                            {data.canPublish && waiting > 0 && (
                                <div className="post-strip" role="status">
                                    <Icon name="clock" />
                                    <span className="grow">{waiting === 1 ? "1 post waits for your approval" : `${waiting} posts wait for your approval`}</span>
                                    {filter !== "awaiting_approval" && (
                                        <button type="button" className="btn btn-sm" onClick={() => { setFilter("awaiting_approval"); setPage(1); }}>Show {waiting === 1 ? "it" : "them"}</button>
                                    )}
                                </div>
                            )}
                            <div className="filters">
                                <SearchInput value={typed} onChange={(v) => { setTyped(v); setPage(1); }} placeholder="Search the text" width={220} aria-label="Search the text of the posts" />
                                <ChipGroup value={filter} aria-label="Status" options={FILTERS} onChange={(v) => { setFilter(v); setPage(1); }} />
                            </div>
                            <div className="filters">
                                <PlatformChips value={platform} onChange={(v) => { setPlatform(v); setPage(1); }} />
                            </div>
                            {data.items.length > 0 ? (
                                <ul className="post-grid" aria-label="Posts">
                                    {data.items.map((post) => <PostCard key={post.id} post={post} onImageFailed={imageFailed} />)}
                                </ul>
                            ) : filter !== "all" || search !== "" || platform !== "all" ? (
                                <Empty art="search" title="No posts match" text="No post fits this search and these filters. Try another." />
                            ) : (
                                <Empty art="projects" title="No posts yet"
                                    text={data.canManage ? "Write the first one with New post." : "The posts the social media team writes will show here."} />
                            )}
                            <Pager page={data.page} pageSize={POSTS_PAGE_SIZE} total={data.totalCount} onPage={setPage} anchor={top} />
                        </Panel>
                    )}
        </div>
    );
}

/** A post as it would look on the feed: its first picture square on top, then its words, where it goes and when. */
function PostCard({ post, onImageFailed }: { post: SocialPostSummary; onImageFailed: () => void }) {
    const status = POST_STATUS[post.status];
    return (
        <li {...rowProps("social_post", post.id)}>
            <Link className="post-card" to={`/social/posts/${post.id}`}>
                <span className="post-card-pic">
                    {post.thumbnailUrl ? <img src={post.thumbnailUrl} alt="" loading="lazy" onError={onImageFailed} /> : <Icon name="file" />}
                    <span className={`post-card-status ${status.badge}`}><Icon name={status.icon} />{status.label}</span>
                    {post.pictures > 1 && <span className="post-card-count" aria-label={`${post.pictures} pictures`}><Icon name="grid" />{post.pictures}</span>}
                </span>
                <span className="post-card-body">
                    <span className="post-card-text">{post.caption.trim() ? post.caption : <span className="muted">No text</span>}</span>
                    <span className="grow" />
                    <span className="post-marks">
                        {post.pillar && <span className="badge badge-new">{post.pillar}</span>}
                        {post.targets.map((t, i) => (
                            <span key={i} className="post-mark">
                                <Icon name={post.status === "draft" ? "send" : TARGET_STATUS[t.status].icon} />
                                <Where platform={t.platform} placement={t.placement} size={14}>
                                    {post.status !== "draft" && ` · ${TARGET_STATUS[t.status].label.toLowerCase()}`}
                                </Where>
                            </span>
                        ))}
                    </span>
                    <span className="post-meta muted">
                        {dateOf(post)}
                        {post.createdBy && <> · {post.createdBy.name}</>}
                        {post.scheduledWithNotice ? <> · <span className="badge badge-hold">Proton scheduled it</span></>
                            : post.byProton && <> · <span className="badge">Proton</span></>}
                    </span>
                </span>
            </Link>
        </li>
    );
}

export function PostRow({ post, onImageFailed }: { post: SocialPostSummary; onImageFailed: () => void }) {
    const status = POST_STATUS[post.status];
    return (
        <li {...rowProps("social_post", post.id)}>
            <Link className="post-row" to={`/social/posts/${post.id}`}>
                <span className="post-thumb">
                    {post.thumbnailUrl ? <img src={post.thumbnailUrl} alt="" loading="lazy" onError={onImageFailed} /> : <Icon name="file" />}
                </span>
                <span className="post-main">
                    <span className="post-text">{post.caption.trim() ? post.caption : <span className="muted">No text</span>}</span>
                    <span className="post-marks">
                        {post.pillar && <span className="badge badge-new">{post.pillar}</span>}
                        {post.targets.map((t, i) => (
                            <span key={i} className="post-mark">
                                <Icon name={post.status === "draft" ? "send" : TARGET_STATUS[t.status].icon} />
                                <Where platform={t.platform} placement={t.placement} size={14}>
                                    {post.status !== "draft" && ` · ${TARGET_STATUS[t.status].label.toLowerCase()}`}
                                </Where>
                            </span>
                        ))}
                    </span>
                    <span className="post-meta muted">
                        {dateOf(post)}
                        {post.createdBy && <> · {post.createdBy.name}</>}
                        {post.scheduledWithNotice ? <> · <span className="badge badge-hold">Proton scheduled it</span></>
                            : post.byProton && <> · <span className="badge">Proton</span></>}
                    </span>
                </span>
                <span className={status.badge}><Icon name={status.icon} />{status.label}</span>
            </Link>
        </li>
    );
}

function Loading() {
    return (
        <div className="panel"><div className="panel-body" aria-busy="true" aria-label="Loading">
            <div className="post-grid">
                {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="post-card">
                        <span className="post-card-pic"><Skeleton width="100%" height="100%" style={{ borderRadius: 0 }} /></span>
                        <span className="post-card-body"><Skeleton width="80%" height={13} /><Skeleton width="50%" style={{ marginTop: 6 }} /></span>
                    </div>
                ))}
            </div>
        </div></div>
    );
}
