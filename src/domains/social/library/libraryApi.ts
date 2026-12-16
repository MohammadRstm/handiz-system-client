import { useEffect, useRef } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { http } from "@/api/http";
import { keys } from "@/api/keys";
import type { Schemas } from "@/api/types";

export type SocialAssets = Schemas["SocialAssetsResponse"];
export type SocialAsset = Schemas["SocialAssetResponse"];
export type SocialAssetDetail = Schemas["SocialAssetDetailResponse"];
export type SocialAssetBody = Schemas["UpdateSocialAssetRequest"];
export type WebsitePicturesProject = Schemas["WebsitePicturesProjectResponse"];
export type WebsitePicture = Schemas["WebsitePictureResponse"];
export type ProjectPictures = Schemas["ProjectPicturesResponse"];
export type ProjectPicture = Schemas["ProjectPictureResponse"];
export type SocialAssetOrigin = Schemas["SocialAssetOriginResponse"];
export type SocialGenerations = Schemas["SocialGenerationsResponse"];
export type SocialGeneration = Schemas["SocialGenerationResponse"];
export type SocialGenerationKind = Schemas["SocialGenerationKind"];
export type SocialGenerationEstimate = Schemas["SocialGenerationEstimateResponse"];
export type SocialGenerationBody = Schemas["CreateSocialGenerationRequest"];
export type SocialPrompt = Schemas["SocialPromptResponse"];
export type SocialPromptBody = Schemas["CreateSocialPromptRequest"];

export const ASSETS = "/social/assets";
export const GENERATIONS = "/social/generations";
export const PROMPTS = "/social/prompts";

/** Items on a page of the library. */
export const LIBRARY_PAGE_SIZE = 60;

/** The most website pictures that can be brought in at once (the API's limit). */
export const IMPORT_LIMIT = 50;

/** The most pictures of a project that can be brought in at once (the API's limit). */
export const PROJECT_IMPORT_LIMIT = 30;

/** The longest each text of an item may be (the API's limits), so the form can say so while it is typed. */
export const ASSET_LIMITS = { name: 200, note: 500, credit: 150 };

/** Waits in milliseconds, so a test can shorten them: how often the list is asked again while an item is being prepared. */
export const LIBRARY_MS = { poll: 3000 };

/** How often what Higgsfield is making is asked again, in milliseconds, while anything is being made. */
export const GENERATION_MS = { poll: 10_000 };

/** The longest a note to Higgsfield may be (the API's limit). */
export const GENERATION_NOTE_MAX = 300;

/** The preset of a job made from the person's own prompt, and the longest that prompt and a saved one's name may be (the API's). */
export const OWN_PROMPT = "own";
export const PROMPT_LIMITS = { text: 1000, name: 80 };

export type LibrarySource = "all" | "upload" | "website" | "project" | "generated";

/** Which kind of item a list shows: both, only pictures or only videos. */
export type LibraryKind = "all" | "photo" | "video";

/** The choices of kind, as chips. */
export const KINDS: { value: LibraryKind; label: string }[] = [
    { value: "all", label: "All" },
    { value: "photo", label: "Pictures" },
    { value: "video", label: "Videos" },
];

/** The file endings of the videos the library takes (the API's own); a list of the accepted endings has them only while the server takes videos. */
export const VIDEO_EXTENSIONS = ["mp4", "m4v", "mov"];

export type LibraryQuery = {
    search: string;
    source: LibrarySource;
    /** Pictures, videos or both; left out, both. */
    kind?: LibraryKind;
    page: number;
    /** Only the pictures that are ready, as a post's picker lists them. */
    ready?: boolean;
};

type ListParams = { search?: string; source?: Exclude<LibrarySource, "all">; kind?: "photo" | "video"; status?: "ready"; page: number; pageSize: number };

const paramsOf = ({ search, source, kind = "all", page, ready }: LibraryQuery): ListParams => ({
    ...(search ? { search } : {}),
    ...(source === "all" ? {} : { source }),
    ...(kind === "all" ? {} : { kind }),
    ...(ready ? { status: "ready" as const } : {}),
    page,
    pageSize: LIBRARY_PAGE_SIZE,
});

/** An item still being prepared by the API: its working copy and thumbnail aren't there yet. */
export const isPreparing = (asset: SocialAsset) => asset.status === "processing";

/**
 * A page of the media library (any social media permission), newest first. While anything on it is being prepared it is
 * asked again every few seconds, until nothing is.
 */
export function useSocialAssets(query: LibraryQuery) {
    const params = paramsOf(query);
    return useQuery({
        queryKey: keys.social.assets.list(params),
        queryFn: async () => (await http.get<SocialAssets>(ASSETS, { params })).data,
        placeholderData: keepPreviousData,
        refetchInterval: (q) => (q.state.data?.items.some(isPreparing) ? LIBRARY_MS.poll : false),
    });
}

/** One item, with a link to its larger working copy to preview. */
export function useSocialAsset(id: number | null) {
    return useQuery({
        queryKey: keys.social.assets.one(id ?? 0),
        queryFn: async () => (await http.get<SocialAssetDetail>(`${ASSETS}/${id}`)).data,
        enabled: id != null,
    });
}

/** Saves an item's name, note and credit (social:manage). */
export function useUpdateSocialAsset(id: number) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (body: SocialAssetBody) => (await http.put<SocialAsset>(`${ASSETS}/${id}`, body)).data,
        onSuccess: (asset) => {
            queryClient.setQueryData<SocialAssetDetail>(keys.social.assets.one(id), (detail) => detail && { ...detail, asset });
            void queryClient.invalidateQueries({ queryKey: keys.social.assets.lists });
        },
    });
}

/** Deletes an item and its files for everyone (social:manage). */
export function useDeleteSocialAsset(id: number) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async () => { await http.delete(`${ASSETS}/${id}`); },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: keys.social.assets.lists });
        },
    });
}

/** A short-lived link to the item's working copy, or to its original while it is kept. */
export async function getAssetLink(id: number, original: boolean) {
    return (await http.get<Schemas["SocialAssetLinkResponse"]>(`${ASSETS}/${id}/link`, { params: { original } })).data;
}

/** Saves what a signed link points to: the link is a download, not a page. */
export function saveLink(url: string, fileName: string) {
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.style.display = "none";
    document.body.append(a);
    a.click();
    a.remove();
}

/** The website's published projects with their pictures, and which are already in the library (social:manage). */
export function useWebsitePictures() {
    return useQuery({
        queryKey: keys.social.assets.websitePictures,
        queryFn: async () => (await http.get<WebsitePicturesProject[]>(`${ASSETS}/website-pictures`)).data,
        // what is in the library changes under it: it is asked again each time the window opens
        staleTime: 0,
    });
}

/** Brings website pictures into the library (social:manage); the API answers with the items it added. */
export function useImportWebsitePictures() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (fileIds: number[]) => (await http.post<SocialAsset[]>(`${ASSETS}/website-pictures/import`, { fileIds })).data,
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: keys.social.assets.lists });
            void queryClient.invalidateQueries({ queryKey: keys.social.assets.websitePictures });
        },
    });
}

/** A Design project's JPEG, PNG and WebP pictures, and which the library already has (social:manage, and the right to open the project's files). */
export function useProjectPictures(projectId: number | null) {
    return useQuery({
        queryKey: keys.social.assets.projectPictures(projectId ?? 0),
        queryFn: async () => (await http.get<ProjectPictures>(`${ASSETS}/project-pictures/${projectId}`)).data,
        enabled: projectId != null,
        // what is in the library changes under it: it is asked again each time the project is opened
        staleTime: 0,
        // a refusal (the project isn't theirs to open) is final: asking again changes nothing
        retry: false,
    });
}

/** Brings a project's pictures into the library (social:manage); the API answers with the items it added. */
export function useImportProjectPictures() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ projectId, itemIds }: { projectId: number; itemIds: number[] }) =>
            (await http.post<SocialAsset[]>(`${ASSETS}/project-pictures/import`, { projectId, itemIds })).data,
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: keys.social.assets.lists });
            void queryClient.invalidateQueries({ queryKey: [...keys.social.assets.all, "project-pictures"] });
        },
    });
}

/**
 * A new item, shown at once: put first on the library's first page (as it was uploaded, not searched for), and the
 * lists are asked again for the API's own order and counts.
 */
export function showUploaded(queryClient: QueryClient, asset: SocialAsset) {
    for (const cached of queryClient.getQueryCache().findAll({ queryKey: keys.social.assets.lists })) {
        const params = cached.queryKey[3] as ListParams;
        if (params.page !== 1 || params.search || params.status || (params.source && params.source !== "upload")) continue;
        if (params.kind && params.kind !== asset.kind) continue;
        queryClient.setQueryData<SocialAssets>(cached.queryKey, (list) => list && !list.items.some((i) => i.id === asset.id)
            ? { ...list, items: [asset, ...list.items].slice(0, list.pageSize), totalCount: list.totalCount + 1 }
            : list);
    }
    void queryClient.invalidateQueries({ queryKey: keys.social.assets.lists });
}

/** A job Higgsfield hasn't finished: waiting to be sent, or being made. */
export const isMaking = (job: SocialGeneration) => job.status === "queued" || job.status === "running";

/**
 * What Higgsfield is making and made lately, what can be made, and the month's spending for those who see prices (any
 * social media permission). While anything is being made it is asked again every few seconds.
 */
export function useSocialGenerations() {
    return useQuery({
        queryKey: keys.social.generations.list,
        queryFn: async () => (await http.get<SocialGenerations>(GENERATIONS)).data,
        refetchInterval: (q) => (q.state.data?.items.some(isMaking) ? GENERATION_MS.poll : false),
    });
}

/** What making it would cost, and whether it fits the month (social:manage). A video's price depends on its length. */
export function useGenerationEstimate(kind: SocialGenerationKind, durationSeconds: number | null) {
    return useQuery({
        queryKey: keys.social.generations.estimate(kind, durationSeconds),
        queryFn: async () => (await http.get<SocialGenerationEstimate>(`${GENERATIONS}/estimate`, {
            params: { kind, ...(durationSeconds != null ? { durationSeconds } : {}) },
        })).data,
        // Higgsfield not being reachable is shown in the window: asking again at once changes nothing
        retry: false,
    });
}

/** Asks Higgsfield to make something from a library picture (social:manage). It is made in the background. */
export function useMakeSocialMedia() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (body: SocialGenerationBody) => (await http.post<SocialGeneration>(GENERATIONS, body)).data,
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: keys.social.generations.all });
        },
    });
}

/** The prompts people saved for one recipe, by name (any social media permission). */
export function useSavedPrompts(kind: SocialGenerationKind) {
    return useQuery({
        queryKey: keys.social.prompts.list(kind),
        queryFn: async () => (await http.get<SocialPrompt[]>(PROMPTS, { params: { kind } })).data,
    });
}

/** Saves a prompt to pick again, under a name its recipe doesn't use yet (social:manage). Never done on its own. */
export function useSavePrompt() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (body: SocialPromptBody) => (await http.post<SocialPrompt>(PROMPTS, body)).data,
        onSuccess: () => void queryClient.invalidateQueries({ queryKey: keys.social.prompts.all }),
    });
}

/** A saved prompt's new name and text (social:manage). What was made from it keeps the text it was sent. */
export function useUpdatePrompt() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ id, name, text }: { id: number; name: string; text: string }) =>
            (await http.put<SocialPrompt>(`${PROMPTS}/${id}`, { name, text })).data,
        onSuccess: () => void queryClient.invalidateQueries({ queryKey: keys.social.prompts.all }),
    });
}

/** Deletes a saved prompt for everyone (social:manage). */
export function useDeletePrompt() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (id: number) => { await http.delete(`${PROMPTS}/${id}`); },
        onSuccess: () => void queryClient.invalidateQueries({ queryKey: keys.social.prompts.all }),
    });
}

/** When a job Higgsfield was making ends, what it made is in the library: the library's lists are asked again. */
export function useLibraryFollowsMaking(jobs: SocialGeneration[] | undefined) {
    const queryClient = useQueryClient();
    const making = useRef<Set<number> | null>(null);
    useEffect(() => {
        if (!jobs) return;
        const now = new Set(jobs.filter(isMaking).map((j) => j.id));
        const ended = making.current != null && [...making.current].some((id) => !now.has(id));
        making.current = now;
        if (ended) void queryClient.invalidateQueries({ queryKey: keys.social.assets.lists });
    }, [jobs, queryClient]);
}
