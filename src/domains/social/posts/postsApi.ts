import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useEffectEvent } from "react";
import { http } from "@/api/http";
import { keys } from "@/api/keys";
import type { Schemas } from "@/api/types";

export type SocialPosts = Schemas["SocialPostsResponse"];
export type SocialPostSummary = Schemas["SocialPostSummaryResponse"];
export type SocialPost = Schemas["SocialPostResponse"];
export type SocialPostMedia = Schemas["SocialPostMediaResponse"];
export type SocialPostTarget = Schemas["SocialPostTargetResponse"];
export type SocialPostOptions = Schemas["SocialPostOptionsResponse"];
export type SocialPostAccount = Schemas["SocialPostAccountResponse"];
export type SocialPostLimits = Schemas["SocialPostLimitsResponse"];
export type SocialPostBody = Schemas["SocialPostRequest"];
export type SocialPostVideo = Schemas["SocialPostVideoResponse"];
export type SocialVideoCut = Schemas["SocialVideoCutResponse"];
export type SocialVideoCutBody = Schemas["SocialVideoCutRequest"];
export type VideoState = Schemas["SocialVideoState"];
export type PostStatus = Schemas["SocialPostStatus"];
export type TargetStatus = Schemas["SocialTargetStatus"];
export type Placement = Schemas["SocialPlacement"];
export type Platform = Schemas["SocialPlatform"];

export const POSTS = "/social/posts";

/** Posts on a page of the list (the API's default). */
export const POSTS_PAGE_SIZE = 30;

/**
 * Waits in milliseconds, so a test can shorten them: how often a post is asked again while it is going out, and how
 * close to its time a scheduled post has to be before it is.
 */
export const POSTS_MS = { poll: 3000, soon: 2 * 60_000, video: 10_000 };

/** Whether any video of a post is still being made ready. */
export const isMakingVideo = (post: Pick<SocialPost, "media">) => post.media.some((m) => m.video?.state === "processing");

/**
 * Whether a post's page should ask for it again every few seconds: it is going out, or it is scheduled and its time
 * is within the next two minutes or has passed. A post scheduled for later changes through the live `social` signal.
 */
export function isDue(post: Pick<SocialPost, "status" | "scheduledAt">, now = Date.now()): boolean {
    if (post.status === "publishing") return true;
    return post.status === "scheduled" && post.scheduledAt != null && new Date(post.scheduledAt).getTime() - now <= POSTS_MS.soon;
}

const MAX_TIMER_MS = 2 ** 31 - 1;

type ListParams = { status?: PostStatus; campaignId?: number; search?: string; platform?: Platform; page: number; pageSize: number };

/** What a page of posts is narrowed to besides its status and page: words in the text, and one platform. */
export type PostsNarrowing = { campaignId?: number | null; search?: string; platform?: Platform | "all" };

/** A page of posts (any social media permission), the most recently changed first, narrowed to one status, one campaign, words in the text and one platform, or not. */
export function usePosts(status: PostStatus | "all", page: number, { campaignId = null, search = "", platform = "all" }: PostsNarrowing = {}) {
    const params: ListParams = {
        ...(status === "all" ? {} : { status }), ...(campaignId != null ? { campaignId } : {}),
        ...(search.trim() ? { search: search.trim().slice(0, 100) } : {}), ...(platform !== "all" ? { platform } : {}),
        page, pageSize: POSTS_PAGE_SIZE,
    };
    return useQuery({
        queryKey: keys.social.posts.list(params),
        queryFn: async () => (await http.get<SocialPosts>(POSTS, { params })).data,
        placeholderData: keepPreviousData,
    });
}

/** What the composer offers (any social media permission). */
export function usePostOptions() {
    return useQuery({
        queryKey: keys.social.posts.options,
        queryFn: async () => (await http.get<SocialPostOptions>(`${POSTS}/options`)).data,
    });
}

/**
 * One post in full. While it is going out, or scheduled for a time that is about here, it is asked again every few
 * seconds until it settles; while one of its videos is being made ready it is asked every ten seconds, in case the live
 * `social` signal that says the file is made doesn't arrive. A post scheduled for later isn't: it is asked again when its time gets near, and whenever
 * the live `social` signal says it changed.
 */
export function usePost(id: number | null) {
    const query = useQuery({
        queryKey: keys.social.posts.one(id ?? 0),
        queryFn: async () => (await http.get<SocialPost>(`${POSTS}/${id}`)).data,
        enabled: id != null,
        refetchInterval: (q) => (q.state.data && isDue(q.state.data) ? POSTS_MS.poll : q.state.data && isMakingVideo(q.state.data) ? POSTS_MS.video : false),
    });
    const reload = useEffectEvent(() => { void query.refetch(); });
    const status = query.data?.status;
    const scheduledAt = query.data?.scheduledAt;
    useEffect(() => {
        if (status !== "scheduled" || !scheduledAt) return;
        const wait = new Date(scheduledAt).getTime() - POSTS_MS.soon - Date.now();
        if (wait <= 0) return;
        const timer = setTimeout(reload, Math.min(MAX_TIMER_MS, wait));
        return () => clearTimeout(timer);
    }, [status, scheduledAt]);
    return query;
}

/** How many posts wait for approval (any social media permission): a page of one, for its total. */
export function useAwaitingCount(enabled: boolean) {
    const params: ListParams = { status: "awaiting_approval", page: 1, pageSize: 1 };
    return useQuery({
        queryKey: keys.social.posts.list(params),
        queryFn: async () => (await http.get<SocialPosts>(POSTS, { params })).data.totalCount,
        enabled,
    });
}

/** What changes when a post does: the post, the lists, the kinds of content in use, and which pictures the library says are in a post. */
function changed(queryClient: QueryClient, post?: SocialPost) {
    if (post) queryClient.setQueryData(keys.social.posts.one(post.id), post);
    void queryClient.invalidateQueries({ queryKey: keys.social.posts.lists });
    void queryClient.invalidateQueries({ queryKey: keys.social.posts.options });
    void queryClient.invalidateQueries({ queryKey: keys.social.assets.lists });
    void queryClient.invalidateQueries({ queryKey: keys.social.calendar.all });
    // a campaign counts its posts and lists them
    void queryClient.invalidateQueries({ queryKey: keys.social.campaigns.all });
    void queryClient.invalidateQueries({ queryKey: keys.social.ideas });
}

/** Saves a post (social:manage): a new one when it has no id yet, otherwise the whole post again. The API answers with what it holds. */
export function useSavePost(id: number | null) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (body: SocialPostBody) => (id == null ? await http.post<SocialPost>(POSTS, body) : await http.put<SocialPost>(`${POSTS}/${id}`, body)).data,
        onSuccess: (post) => changed(queryClient, post),
    });
}

/**
 * Sets Instagram's AI label on a post (social:manage): on, off, or null to leave it to the media (on while any picture
 * was made with AI). A scheduled post changed by someone who doesn't publish waits for approval again.
 */
export function useSetAiLabel(id: number) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (on: boolean | null) => (await http.put<SocialPost>(`${POSTS}/${id}/ai-label`, { on })).data,
        onSuccess: (post) => changed(queryClient, post),
    });
}

/** Whether the saved post goes to Instagram, the only platform with an AI label. */
export const goesToInstagram = (post: Pick<SocialPost, "targets">) => post.targets.some((t) => t.platform === "instagram");

/** Removes a draft or a failed post (social:manage). */
export function useDeletePost(id: number) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async () => { await http.delete(`${POSTS}/${id}`); },
        onSuccess: () => changed(queryClient),
    });
}

/** Sends a post out now (social:publish). */
export function usePublishPost(id: number) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async () => (await http.post<SocialPost>(`${POSTS}/${id}/publish`)).data,
        onSuccess: (post) => changed(queryClient, post),
    });
}

/** Sends the places that failed again (social:publish); the ones that are out are left alone. */
export function useRetryPost(id: number) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async () => (await http.post<SocialPost>(`${POSTS}/${id}/retry`)).data,
        onSuccess: (post) => changed(queryClient, post),
    });
}

/** Says what became of a place nobody could tell had gone out (social:publish): it is on the platform, or it isn't. */
export function useResolveTarget(id: number) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ targetId, published }: { targetId: number; published: boolean }) =>
            (await http.post<SocialPost>(`${POSTS}/${id}/targets/${targetId}/resolve`, { published })).data,
        onSuccess: (post) => changed(queryClient, post),
    });
}

/** Sends a post for approval (social:manage), with the time its writer would like it to go out, if any. */
export function useSubmitPost(id: number) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (scheduledAt: string | null) => (await http.post<SocialPost>(`${POSTS}/${id}/submit`, scheduledAt ? { scheduledAt } : {})).data,
        onSuccess: (post) => changed(queryClient, post),
    });
}

/** Sets the time a post goes out, or gives a scheduled post another (social:publish). */
export function useSchedulePost(id: number) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (scheduledAt: string) => (await http.post<SocialPost>(`${POSTS}/${id}/schedule`, { scheduledAt })).data,
        onSuccess: (post) => changed(queryClient, post),
    });
}

/** Sends a post that waits for approval back to its writer, with a note of what to change (social:publish). */
export function useReturnPost(id: number) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (note: string) => (await http.post<SocialPost>(`${POSTS}/${id}/return`, { note: note.trim() || null })).data,
        onSuccess: (post) => changed(queryClient, post),
    });
}

/** Moves a waiting or scheduled post back to drafts (social:manage). */
export function useWithdrawPost(id: number) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async () => (await http.post<SocialPost>(`${POSTS}/${id}/withdraw`)).data,
        onSuccess: (post) => changed(queryClient, post),
    });
}

/**
 * Gives a post on the calendar another time: whoever publishes sets it, anyone else asks for it and the post waits for
 * approval. The API checks the time and says why it can't be that (`scheduledAt`).
 */
export function useMovePost() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ id, scheduledAt, publishes }: { id: number; scheduledAt: string; publishes: boolean }) =>
            (await http.post<SocialPost>(`${POSTS}/${id}/${publishes ? "schedule" : "submit"}`, { scheduledAt })).data,
        onSuccess: (post) => changed(queryClient, post),
    });
}

export type SocialRenderDetail = Schemas["SocialRenderDetailResponse"];
export type SocialShape = Schemas["SocialShape"];

const renderPath = (postId: number, mediaId: number, shape: SocialShape) => `${POSTS}/${postId}/media/${mediaId}/renders/${shape}`;

/** The edited picture of a post for a shape, with the editor's saved state to carry on from (any social media permission). It is a 404 while the picture is only fitted automatically. */
export async function fetchRender(postId: number, mediaId: number, shape: SocialShape): Promise<SocialRenderDetail> {
    return (await http.get<SocialRenderDetail>(renderPath(postId, mediaId, shape))).data;
}

export type RenderFile = { mediaId: number; shape: SocialShape; file: Blob; designState: string | null };

/**
 * Keeps an edited picture as the one that goes out for a shape (social:manage). The API answers with the whole post.
 * Editing a scheduled post as someone who doesn't publish sends it back to wait for approval.
 */
export function useSaveRender(postId: number) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ mediaId, shape, file, designState }: RenderFile) => {
            const form = new FormData();
            form.append("file", file, "edited.jpg");
            if (designState) form.append("designState", designState);
            return (await http.put<SocialPost>(renderPath(postId, mediaId, shape), form)).data;
        },
        onSuccess: (post) => changed(queryClient, post),
    });
}

/** Drops an edit, so the picture is fitted automatically again for that shape (social:manage). The API answers with the whole post. */
export function useDeleteRender(postId: number) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ mediaId, shape }: { mediaId: number; shape: SocialShape }) => (await http.delete<SocialPost>(renderPath(postId, mediaId, shape))).data,
        onSuccess: (post) => changed(queryClient, post),
    });
}

const videoPath = (postId: number, mediaId: number) => `${POSTS}/${postId}/media/${mediaId}/video`;

/**
 * Saves how a post's video is cut (social:manage). The API answers with the whole post, whose video is then being
 * made ready; it says when it is with the live `social` signal.
 */
export function useSaveVideoCut(postId: number) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ mediaId, cut }: { mediaId: number; cut: SocialVideoCutBody }) => (await http.put<SocialPost>(videoPath(postId, mediaId), cut)).data,
        onSuccess: (post) => changed(queryClient, post),
    });
}

/** Drops a video's cut (social:manage), so it goes out as the library keeps it, or whole on a black ground. The API answers with the whole post. */
export function useRemoveVideoCut(postId: number) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (mediaId: number) => (await http.delete<SocialPost>(videoPath(postId, mediaId))).data,
        onSuccess: (post) => changed(queryClient, post),
    });
}
