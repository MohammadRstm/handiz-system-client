import { http, HttpResponse, type RequestHandler } from "msw";
import type { SocialCampaigns } from "../campaigns/campaignsApi";
import type { SocialSettings } from "../socialApi";
import type { PostStatus, SocialPost, SocialPostBody, SocialPostMedia, SocialPostOptions, SocialPosts, SocialPostSummary, SocialPostTarget, SocialRenderDetail, SocialShape } from "./postsApi";

/** What the posts' tests share: the API's shapes as small builders, and a mock of one post that a test can change. */

export const postsPath = "/api/social/posts";

/** Two connected accounts, unless a test says otherwise: the company's Facebook Page and its Instagram account. */
export const accountsOf = (): SocialPostOptions["accounts"] => [
    { id: 1, platform: "facebook", name: "ID InDetails", status: "ok", placements: ["feed", "story", "reel"] },
    { id: 2, platform: "instagram", name: "idindetails", status: "ok", placements: ["feed", "story", "reel"] },
];

/** What the composer offers, with the platforms' real limits, unless a test says otherwise. */
export const optionsOf = (change: Partial<SocialPostOptions> = {}): SocialPostOptions => ({
    configured: true,
    accounts: accountsOf(),
    limits: { instagramCaption: 2200, facebookCaption: 63206, instagramHashtags: 30, instagramMentions: 20, altText: 1000, instagramPictures: 10, pictures: 20, pillar: 40,
        minVideoSeconds: 3, storySeconds: 60, instagramReelSeconds: 900, facebookReelSeconds: 90, videoTitle: 60 },
    pillars: ["Projects", "Team"],
    ...change,
});

/** The media settings as the API answers them: no logo and no closing line, unless a test says otherwise. */
export const settingsOf = (change: Partial<SocialSettings> = {}): SocialSettings => ({
    keepOriginals: false, retentionDays: 365, minRetentionDays: 30, maxRetentionDays: 730, updatedAt: null,
    logo: null, captionSignOff: null, maxSignOffLength: 500,
    ...change,
});

export const servedOptions = (options: SocialPostOptions = optionsOf()) => http.get(`${postsPath}/options`, () => HttpResponse.json(options));

/** A picture of a saved post, 1,200 × 800, fitted whole for the feed and cut to 9:16 for a story, unless a test says otherwise. */
export const mediaOf = (assetId: number, name: string, change: Partial<SocialPostMedia> = {}): SocialPostMedia => ({
    id: 100 + assetId, assetId, name, kind: "photo", durationSeconds: null, video: null, width: 1200, height: 800, altText: null, available: true,
    thumbnailUrl: `/api/content-store/thumbnails/${assetId}`, workingUrl: `/api/content-store/previews/${assetId}`,
    feed: { x: 0, y: 0, cropWidth: 1200, cropHeight: 800, width: 1200, height: 800 },
    vertical: { x: 346, y: 0, cropWidth: 450, cropHeight: 800, width: 450, height: 800 },
    feedRender: null, verticalRender: null, madeFrom: null,
    ...change,
});

/** A video of a saved post, 1:07 long and 9:16, that nobody cut, unless a test says otherwise. */
export const videoMediaOf = (assetId: number, name: string, change: Partial<SocialPostMedia> = {}): SocialPostMedia =>
    mediaOf(assetId, name, {
        kind: "video", durationSeconds: 67, width: 1080, height: 1920, feed: null, vertical: null, feedRender: null, verticalRender: null,
        workingUrl: `/api/content-store/videos/${assetId}.mp4`,
        video: { state: "as_is", seconds: 67, cut: null, url: null },
        ...change,
    });

export const targetOf = (id: number, platform: "facebook" | "instagram", placement: SocialPostTarget["placement"], change: Partial<SocialPostTarget> = {}): SocialPostTarget => ({
    id, accountId: platform === "facebook" ? 1 : 2, platform, accountName: platform === "facebook" ? "ID InDetails" : "idindetails", placement,
    caption: null, status: "pending", permalink: null, errorMessage: null, publishedAt: null, ...change,
});

/** A draft by Maya, unless a test says otherwise: a text, one picture, going to the Instagram post, that the caller may change and send. */
export const postOf = (id: number, change: Partial<SocialPost> = {}): SocialPost => ({
    id, status: "draft", caption: "Our new villa is open", pillar: "Projects", scheduledAt: null, publishedAt: null,
    media: [mediaOf(1, "Lobby", { altText: "The lobby at dusk" })], targets: [targetOf(10, "instagram", "feed")], problems: [], warnings: [],
    canEdit: true, canPublish: true, canRetry: false, canDelete: true, canSubmit: true, canSchedule: true, canReturn: false, canWithdraw: false,
    byProton: false, scheduledWithNotice: false, campaign: null, createdBy: { id: 7, name: "Maya" },
    createdAt: "2026-12-01T09:00:00Z", updatedAt: "2026-12-02T10:30:00Z",
    submittedBy: null, submittedAt: null, approvedBy: null, approvedAt: null, linksExpireAt: "2099-01-01T00:00:00Z",
    aiLabel: { on: false, automatic: true, setBy: null, setAt: null },
    ...change,
});

export const summaryOf = (id: number, change: Partial<SocialPostSummary> = {}): SocialPostSummary => ({
    id, status: "draft", caption: "Our new villa is open", pillar: "Projects", scheduledAt: null, publishedAt: null, pictures: 1,
    thumbnailUrl: `/api/content-store/thumbnails/${id}`, targets: [{ platform: "instagram", placement: "feed", status: "pending" }], byProton: false, scheduledWithNotice: false,
    createdBy: { id: 7, name: "Maya" }, updatedAt: "2026-12-02T10:30:00Z", ...change,
});

export const postsOf = (items: SocialPostSummary[], change: Partial<SocialPosts> = {}): SocialPosts => ({
    items, page: 1, pageSize: 30, totalCount: items.length, canManage: true, canPublish: false, linksExpireAt: "2099-01-01T00:00:00Z", ...change,
});

/** The list answering what `box.posts` holds now, and keeping the queries it was asked. */
export function livePosts(initial: SocialPosts) {
    const box = { posts: initial, asked: [] as URLSearchParams[] };
    const handler: RequestHandler = http.get(postsPath, ({ request }) => {
        box.asked.push(new URL(request.url).searchParams);
        return HttpResponse.json(box.posts);
    });
    return { box, handler };
}

const notFound = () => HttpResponse.json({ type: "not_found", code: "not_found", message: "Not found." }, { status: 404 });

/**
 * One post as the API keeps it: read at its address, created by a POST and replaced by a PUT, each answered with the post
 * the body makes (so `box.post` is what is saved), and every body kept. A test changes `box.post` as the API would, and
 * `box.problems` is what the checks find on the next save. Publishing, sending again and settling a place are answered
 * with whatever `box.next` holds, or the post unchanged.
 */
export function livePost(initial: SocialPost | null, names: Record<number, string> = { 1: "Lobby", 2: "Facade at dusk", 3: "Rooftop" }) {
    const box = {
        post: initial,
        problems: [] as string[],
        warnings: [] as string[],
        saved: [] as { method: "POST" | "PUT"; body: SocialPostBody }[],
        calls: [] as string[],
        refuse: null as { status: number; body: object } | null,
        /** What the approval steps (send for approval, schedule, send back, back to drafts) answer with instead of their usual result. */
        refuseStep: null as { status: number; body: object } | null,
        next: null as SocialPost | null,
        /** The status a save leaves the post in; a draft unless a test says the post stays where it was. */
        statusAfterSave: "draft" as PostStatus,
        /** How many times the post was read. */
        gets: 0,
        /** The bodies of the approval steps, by step. */
        bodies: [] as { step: string; body: Record<string, unknown> }[],
        /** What the composer asks of the media settings (the logo and the closing line). */
        settings: settingsOf(),
        /** The campaigns the composer offers, and the campaign calls made on a saved post. */
        campaigns: { items: [], canManage: true } as SocialCampaigns,
        campaignCalls: [] as (number | null)[],
    };
    const made = (id: number, body: SocialPostBody): SocialPost => ({
        ...(box.post ?? postOf(id)),
        id,
        status: box.statusAfterSave,
        caption: body.caption ?? "",
        pillar: body.pillar ?? null,
        // a video the post already holds stays as it was (its cut included); anything else is a picture
        media: (body.media ?? []).map((m) => box.post?.media.find((k) => k.assetId === m.assetId && k.kind === "video")
            ?? mediaOf(m.assetId ?? 0, names[m.assetId ?? 0] ?? `Picture ${m.assetId}`, { altText: m.altText ?? null })),
        targets: (body.targets ?? []).map((t, i) => targetOf(200 + i, t.accountId === 1 ? "facebook" : "instagram", t.placement ?? "feed", { caption: t.caption ?? null })),
        problems: box.problems,
        warnings: box.warnings,
        canEdit: true,
        canRetry: false,
    });
    const answer = (after: (post: SocialPost) => SocialPost = (p) => p) => () => {
        if (!box.post) return notFound();
        const next = box.next ?? after(box.post);
        box.post = next;
        return HttpResponse.json(next);
    };
    const handlers: RequestHandler[] = [
        http.get("/api/social/settings", () => HttpResponse.json(box.settings)),
        http.get("/api/social/campaigns", () => HttpResponse.json(box.campaigns)),
        http.put(`${postsPath}/:id/campaign`, async ({ request }) => {
            const { campaignId } = (await request.json()) as { campaignId: number | null };
            box.campaignCalls.push(campaignId);
            const named = box.campaigns.items.find((c) => c.id === campaignId);
            box.post = { ...box.post!, campaign: named ? { id: named.id, name: named.name } : null };
            return HttpResponse.json(box.post);
        }),
        http.get(`${postsPath}/:id`, () => { box.gets += 1; return box.post ? HttpResponse.json(box.post) : notFound(); }),
        http.post(postsPath, async ({ request }) => {
            const body = (await request.json()) as SocialPostBody;
            box.saved.push({ method: "POST", body });
            if (box.refuse) return HttpResponse.json(box.refuse.body, { status: box.refuse.status });
            box.post = made(12, body);
            return HttpResponse.json(box.post, { status: 201 });
        }),
        http.put(`${postsPath}/:id`, async ({ request, params }) => {
            const body = (await request.json()) as SocialPostBody;
            box.saved.push({ method: "PUT", body });
            if (box.refuse) return HttpResponse.json(box.refuse.body, { status: box.refuse.status });
            box.post = made(Number(params.id), body);
            return HttpResponse.json(box.post);
        }),
        http.delete(`${postsPath}/:id`, () => {
            box.calls.push("delete");
            box.post = null;
            return new HttpResponse(null, { status: 204 });
        }),
        http.post(`${postsPath}/:id/publish`, () => { box.calls.push("publish"); return answer()(); }),
        ...(["submit", "schedule", "return", "withdraw"] as const).map((step) => http.post(`${postsPath}/:id/${step}`, async ({ request }) => {
            const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
            box.bodies.push({ step, body });
            if (box.refuseStep) return HttpResponse.json(box.refuseStep.body, { status: box.refuseStep.status });
            const to: Record<typeof step, Partial<SocialPost>> = {
                submit: { status: "awaiting_approval", scheduledAt: (body.scheduledAt as string | undefined) ?? box.post?.scheduledAt ?? null },
                schedule: { status: "scheduled", scheduledAt: body.scheduledAt as string },
                return: { status: "draft" },
                withdraw: { status: "draft" },
            };
            return answer((p) => ({ ...p, ...to[step] }))();
        })),
        http.post(`${postsPath}/:id/retry`, () => { box.calls.push("retry"); return answer()(); }),
        http.post(`${postsPath}/:id/targets/:targetId/resolve`, async ({ request, params }) => {
            box.calls.push(`resolve ${params.targetId} ${JSON.stringify(await request.json())}`);
            return answer()();
        }),
    ];
    return { box, handlers };
}

/** The refusal the API gives a post it can't take: `400 validation_failed`, its messages keyed by the part of the post they are about. */
export const refusedFields = (errors: Record<string, string[]>) => ({
    status: 400,
    body: { type: "validation", code: "validation_failed", message: "One or more values are not valid.", errors },
});

/**
 * The edited pictures of a post, as the API keeps them: a picture's saved edit read at its address, replaced by a PUT
 * (the file, the saved state and the shape it was sent for are kept) and dropped by a DELETE. Each answers the post, which
 * `post.box.post` then holds. `box.refuse` makes the next PUT or DELETE refuse instead.
 */
export function liveRenders(post: ReturnType<typeof livePost>) {
    const box = {
        details: {} as Record<string, SocialRenderDetail>,
        gets: [] as string[],
        puts: [] as { mediaId: number; shape: string; fileType: string | null; designState: string | null }[],
        deletes: [] as string[],
        refuse: null as { status: number; body: object } | null,
        /** The status the post is left in by a change, when it isn't the one it had. */
        statusAfter: null as PostStatus | null,
        /** The size of the picture a PUT keeps. */
        size: { width: 1080, height: 1350 },
    };
    const path = `${postsPath}/:id/media/:mediaId/renders/:shape`;
    const change = (mediaId: number, shape: SocialShape, render: SocialPostMedia["feedRender"]) => {
        const current = post.box.post!;
        post.box.post = {
            ...current,
            status: box.statusAfter ?? current.status,
            media: current.media.map((m) => (m.id === mediaId ? { ...m, [shape === "feed" ? "feedRender" : "verticalRender"]: render } : m)),
        };
        return HttpResponse.json(post.box.post);
    };
    const handlers: RequestHandler[] = [
        http.get(path, ({ params }) => {
            const key = `${params.mediaId}/${params.shape}`;
            box.gets.push(key);
            return box.details[key] ? HttpResponse.json(box.details[key]) : notFound();
        }),
        http.put(path, async ({ request, params }) => {
            // the multipart body is read as text: the test environment's files aren't ones the request can parse
            const raw = await request.text();
            const part = (name: string) => new RegExp(String.raw`name="${name}"(?:; filename="([^"]*)")?\r\n(?:Content-Type: ([^\r]*)\r\n)?\r\n([\s\S]*?)\r\n--`).exec(raw);
            const file = part("file");
            box.puts.push({
                mediaId: Number(params.mediaId), shape: String(params.shape), designState: part("designState")?.[3] ?? null,
                fileType: file?.[2] ?? null,
            });
            if (box.refuse) return HttpResponse.json(box.refuse.body, { status: box.refuse.status });
            const shape = params.shape as SocialShape;
            return change(Number(params.mediaId), shape, {
                edited: true, sizeBytes: 90_000, url: `/api/content-store/renders/${params.mediaId}-${shape}-edited`,
                width: shape === "feed" ? box.size.width : 1080, height: shape === "feed" ? box.size.height : 1920,
            });
        }),
        http.delete(path, ({ params }) => {
            box.deletes.push(`${params.mediaId}/${params.shape}`);
            if (box.refuse) return HttpResponse.json(box.refuse.body, { status: box.refuse.status });
            return change(Number(params.mediaId), params.shape as SocialShape, null);
        }),
    ];
    return { box, handlers };
}

/**
 * The cut of a post's video, as the API keeps it: a PUT keeps the cut and leaves the video being made (`processing`), a
 * DELETE drops it; each answers the post, and every body is kept. `box.refuse` makes the next PUT refuse instead.
 */
export function liveVideo(post: ReturnType<typeof livePost>) {
    const box = { puts: [] as { mediaId: number; body: Record<string, unknown> }[], deletes: [] as number[], refuse: null as { status: number; body: object } | null };
    const path = `${postsPath}/:id/media/:mediaId/video`;
    const change = (mediaId: number, video: SocialPostMedia["video"]) => {
        const current = post.box.post!;
        post.box.post = { ...current, media: current.media.map((m) => (m.id === mediaId ? { ...m, video } : m)) };
        return HttpResponse.json(post.box.post);
    };
    const handlers: RequestHandler[] = [
        http.put(path, async ({ request, params }) => {
            const body = (await request.json()) as Record<string, unknown>;
            box.puts.push({ mediaId: Number(params.mediaId), body });
            if (box.refuse) return HttpResponse.json(box.refuse.body, { status: box.refuse.status });
            const media = post.box.post!.media.find((m) => m.id === Number(params.mediaId))!;
            const end = (body.end as number | null) ?? media.durationSeconds ?? 0;
            return change(media.id, {
                state: "processing", seconds: end - (body.start as number), url: null,
                cut: { start: body.start as number, end: body.end as number | null, fill: body.fill as boolean, coverAt: body.coverAt as number | null, title: body.title as string | null, logo: body.logo as boolean },
            });
        }),
        http.delete(path, ({ params }) => {
            box.deletes.push(Number(params.mediaId));
            const media = post.box.post!.media.find((m) => m.id === Number(params.mediaId))!;
            return change(media.id, { state: "as_is", seconds: media.durationSeconds ?? 0, cut: null, url: null });
        }),
    ];
    return { box, handlers };
}
