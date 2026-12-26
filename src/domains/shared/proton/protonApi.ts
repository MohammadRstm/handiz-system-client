import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { http } from "@/api/http";
import type { Schemas } from "@/api/types";
import { voiceForm } from "@/shared/voice/uploadVoice";

export type ProtonReply = Schemas["ProtonReplyResponse"];
export type ProtonPendingAction = Schemas["ProtonPendingAction"];
/** A card the person answered in their own words (yes or no), or a small change done at once with no card. */
export type ProtonDecided = Schemas["ProtonDecidedAction"];
export type ProtonOutcome = Schemas["ProtonActionOutcomeResponse"];
export type ProtonActionSummary = Schemas["ProtonActionSummaryResponse"];
export type ProtonMemory = Schemas["ProtonMemoryResponse"];
/** A note Proton saved to, or removed from, the memory file it keeps about the person, while it wrote an answer. */
export type ProtonMemoryChange = Schemas["ProtonMemoryChange"];
export type ProtonMemoryFile = Schemas["ProtonMemoryFileResponse"];
export type ProtonRef = Schemas["ProtonRef"];
export type ProtonChoice = Schemas["ProtonChoice"];
export type ProtonQuickReplyOption = Schemas["ProtonQuickReplyOption"];
export type ProtonBriefing = Schemas["ProtonBriefingResponse"];
export type ProtonUsage = Schemas["ProtonUsageResponse"];
/** What Proton is asking the person: it asks before it tells them anything. */
export type ProtonOffer = Schemas["ProtonOfferItem"];
export type ProtonVoiceSession = Schemas["ProtonVoiceSessionResponse"];
/** Something the person asked Proton to keep track of: a promise of theirs, something they wait for, or a reminder. */
export type ProtonCommitment = Schemas["ProtonCommitmentResponse"];
/** What Proton started keeping track of, changed or closed while it wrote an answer. */
export type ProtonCommitmentChange = Schemas["ProtonCommitmentChange"];
/** A change the person confirmed for a later time, still waiting for it. */
export type ProtonScheduledChange = Schemas["ProtonScheduledChangeResponse"];
/** A change confirmed for a later time on the person's Calendar: waiting for it, or what became of it. */
export type ProtonCalendarChange = Schemas["ProtonCalendarChangeResponse"];

/**
 * A question, or one of the buttons of the last reply, with the page the person is on. A button sends only what it
 * is (a record, a fixed reply, a suggestion's place in the list): the API checks it was offered and writes the text.
 */
export type AskBody = {
    conversationId: string | null;
    text?: string;
    page?: Schemas["ProtonPageContext"] | null;
    choice?: { type: Schemas["ProtonRefType"]; id: number };
    reply?: Schemas["ProtonQuickReply"];
    suggestion?: number;
    /** A question said in a voice session: the session, and the voice model's id for this request (asked once). */
    voice?: { sessionId: string; delegationId: string };
    /** `text` is a voice note written out: Proton answers it like a typed question, and checks what may be misheard. */
    voiceNote?: boolean;
};

// every key starts with "proton"
const protonKey = ["proton"] as const;

/** The person's question allowance this month (never money), and whether Proton can answer now. */
export function useProtonUsage(enabled = true) {
    return useQuery({
        queryKey: [...protonKey, "usage"],
        queryFn: async () => (await http.get<ProtonUsage>("/proton/usage")).data,
        enabled,
    });
}

/**
 * What may need the person's attention, for the greeting: no model call and no question used. Asked again at most
 * every five minutes.
 */
export function useProtonBriefing(enabled = true) {
    return useQuery({
        queryKey: [...protonKey, "briefing"],
        queryFn: async () => (await http.get<ProtonBriefing>("/proton/briefing")).data,
        staleTime: 5 * 60_000,
        enabled,
    });
}

/**
 * What Proton is asking the person now, if anything: a short question with no figures, made by the API from what
 * needs their attention and what they were already offered. Asked when a project is opened and every few minutes;
 * no model call and no question used. The API decides when one is due, and returns the same one until it is answered.
 */
export function useProtonOffer(projectId: number | null, enabled = true) {
    return useQuery({
        queryKey: [...protonKey, "offer", projectId],
        queryFn: async () => (await http.post<Schemas["ProtonOfferResponse"]>("/proton/offers/next", { projectId })).data.offer,
        staleTime: 60_000,
        refetchInterval: 3 * 60_000,
        enabled,
    });
}

/** The person's answer to Proton's offer: yes or not now. It is remembered, so the same things aren't offered again. */
export function useAnswerProtonOffer() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async ({ id, answer }: { id: number; answer: "accepted" | "declined" }) => {
            await http.post(`/proton/offers/${id}/answer`, { answer });
        },
        // answered: no page shows it again
        onMutate: () => queryClient.setQueriesData({ queryKey: [...protonKey, "offer"] }, null),
    });
}

/**
 * A change Proton made can touch anything the app shows, so every cached screen is refreshed (`changed`); either way
 * the list of the person's proposals is read again.
 */
export function useRefreshAfterDecision() {
    const queryClient = useQueryClient();
    return (changed: boolean) => {
        if (changed) void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== protonKey[0] });
        void queryClient.invalidateQueries({ queryKey: [...protonKey, "actions"] });
    };
}

/**
 * Confirms or cancels a proposed change: only its id and conversation go to the API, which runs the stored change
 * (or refuses it) itself.
 */
export function useDecideAction() {
    const refresh = useRefreshAfterDecision();
    return useMutation({
        mutationFn: async ({ action, conversationId, decision }: {
            action: ProtonPendingAction; conversationId: string; decision: "confirm" | "cancel";
        }) => (await http.post<ProtonOutcome>(`/proton/actions/${action.id}/${decision}`, { conversationId })).data,
        onSettled: (_outcome, _error, { decision }) => refresh(decision === "confirm"),
    });
}

const myActionsKey = [...protonKey, "actions"] as const;

/**
 * The person's own proposals and what became of them: a card brought back after a reload, or one still being carried
 * out, reads its status here, asked again every few seconds until nothing is running.
 */
export function useMyProtonActions(enabled: boolean) {
    return useQuery({
        queryKey: myActionsKey,
        queryFn: async () => (await http.get<ProtonActionSummary[]>("/proton/actions")).data,
        refetchInterval: (query) => (query.state.data?.some((a) => a.outcome === "running") ? 3_000 : false),
        enabled,
    });
}

/**
 * The same list, read now: what the API's record says when the answer about a change was lost. `serverNow` is the
 * API's clock, which the times in the list are by. Null when it can't be read.
 */
export function useReadMyProtonActions() {
    const queryClient = useQueryClient();
    return async (): Promise<{ actions: ProtonActionSummary[]; serverNow: number } | null> => {
        try {
            const response = await http.get<ProtonActionSummary[]>("/proton/actions");
            queryClient.setQueryData(myActionsKey, response.data);
            return { actions: response.data, serverNow: Date.parse(String(response.headers.date)) || Date.now() };
        } catch {
            return null;
        }
    };
}

/** Everything Proton proposed, to whom, and what was confirmed: for those who manage Proton (proton_budget:manage). */
export function useAllProtonActions() {
    return useQuery({
        queryKey: [...protonKey, "actions", "all"],
        queryFn: async () => (await http.get<ProtonActionSummary[]>("/proton/actions/all")).data,
    });
}

export type ProtonChanges = Schemas["ProtonChangesResponse"];
export type ProtonChangeItem = ProtonChanges["items"][number];

/** What was changed through Proton for the person, newest first. Under the actions' key, so a decided card refreshes it. */
export function useProtonChanges() {
    return useQuery({
        queryKey: [...protonKey, "actions", "changes"],
        queryFn: async () => (await http.get<ProtonChanges>("/proton/changes")).data,
    });
}

/** Asks for the card that puts one of the person's changes back. Nothing changes until that card is confirmed. */
export function useUndoChange() {
    return useMutation({
        mutationFn: async (id: string) => (await http.post<Schemas["ProtonUndoResponse"]>(`/proton/changes/${id}/undo`)).data,
    });
}

/** What Proton remembers for the person between chats. */
export function useProtonMemories() {
    return useQuery({
        queryKey: [...protonKey, "memories"],
        queryFn: async () => (await http.get<ProtonMemory[]>("/proton/memories")).data,
    });
}

/** Saves words the person typed in this chat; the API checks they are theirs and only a preference. */
export function useRemember() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (body: { conversationId: string; text: string }) => (await http.post<ProtonMemory>("/proton/memories", body)).data,
        onSuccess: () => void queryClient.invalidateQueries({ queryKey: [...protonKey, "memories"] }),
    });
}

export function useForgetMemory() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (id: number) => { await http.delete(`/proton/memories/${id}`); },
        onSuccess: () => void queryClient.invalidateQueries({ queryKey: [...protonKey, "memories"] }),
    });
}

const memoryFileKey = [...protonKey, "memory-file"] as const;

/** A change to the memory file (a note Proton saved, or one the person took back): its list is read again. */
export function useRefreshMemoryFile() {
    const queryClient = useQueryClient();
    return () => void queryClient.invalidateQueries({ queryKey: memoryFileKey });
}

/**
 * The memory file Proton keeps about the person: notes it took by itself from what they told it, read in their
 * later chats. Only people who hold proton_memory:use have one.
 */
export function useProtonMemoryFile(enabled: boolean) {
    return useQuery({
        queryKey: memoryFileKey,
        queryFn: async () => (await http.get<ProtonMemoryFile>("/proton/memory-file")).data,
        enabled,
    });
}

const followUpsKey = [...protonKey, "follow-ups"] as const;

/** Something Proton kept track of, or a change it was asked to do later, moved: the list is read again. */
export function useRefreshFollowUps() {
    const queryClient = useQueryClient();
    return () => void queryClient.invalidateQueries({ queryKey: followUpsKey });
}

/** What Proton keeps track of for the person, and the changes they confirmed for later: their own, soonest first. */
export function useProtonFollowUps(enabled: boolean) {
    return useQuery({
        queryKey: followUpsKey,
        queryFn: async () => (await http.get<Schemas["ProtonFollowUpsResponse"]>("/proton/follow-ups")).data,
        enabled,
    });
}

/**
 * What the person's Calendar shows of Proton on some company days (`from` to `to`, both included, at most 62): their
 * commitments due then, open or closed, and the changes they confirmed for then. Read again with the list.
 */
export function useProtonCalendar(from: string, to: string, enabled: boolean) {
    return useQuery({
        queryKey: [...followUpsKey, "calendar", from, to],
        queryFn: async () => (await http.get<Schemas["ProtonCalendarResponse"]>("/proton/follow-ups/calendar", { params: { from, to } })).data,
        enabled,
    });
}

/** Marks one done, or drops it: either way Proton stops bringing it up. */
export function useCloseCommitment() {
    const refresh = useRefreshFollowUps();
    return useMutation({
        mutationFn: async ({ id, done }: { id: number; done: boolean }) =>
            (await http.post<ProtonCommitment>(`/proton/commitments/${id}/close`, { done })).data,
        onSettled: refresh,
    });
}

/** Cancels a change confirmed for later, before its time: it then never runs. */
export function useCancelScheduledChange() {
    const refresh = useRefreshFollowUps();
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (id: string) => (await http.post<ProtonOutcome>(`/proton/scheduled/${id}/cancel`)).data,
        onSettled: () => {
            refresh();
            void queryClient.invalidateQueries({ queryKey: [...protonKey, "actions"] });
        },
    });
}

/** Deletes one of the notes Proton keeps about the person. */
export function useForgetMemoryNote() {
    const refresh = useRefreshMemoryFile();
    return useMutation({
        mutationFn: async (noteId: string) => { await http.delete(`/proton/memory-file/notes/${noteId}`); },
        onSettled: refresh,
    });
}

/** Empties the memory file Proton keeps about the person. */
export function useClearMemoryFile() {
    const refresh = useRefreshMemoryFile();
    return useMutation({
        mutationFn: async () => { await http.delete("/proton/memory-file"); },
        onSettled: refresh,
    });
}

/** Has a recorded voice note written out in words. The API keeps nothing of the recording. */
export async function writeOutVoiceNote(recording: Blob) {
    return (await http.post<Schemas["ProtonVoiceNoteResponse"]>("/proton/voice-notes", voiceForm(recording))).data.text;
}

/**
 * Starts a voice session: the API asks the provider for one with the browser's WebRTC offer and returns its answer.
 * The provider key never comes to the browser.
 */
export async function startVoiceSession(body: { conversationId: string | null; sdp: string }) {
    return (await http.post<ProtonVoiceSession>("/proton/voice/sessions", body)).data;
}

/**
 * Tells the API the person ended their voice session, so the server closes it with the provider even if the browser
 * couldn't. With keepalive it still goes out while the page is being left.
 */
export function endVoiceSession(sessionId: string, token: string | null) {
    return fetch(`/api/proton/voice/sessions/${encodeURIComponent(sessionId)}/end`, {
        method: "POST",
        keepalive: true,
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: "{}",
    }).catch(() => undefined);
}

export type ProtonChatSummary = Schemas["ProtonConversationSummaryResponse"];
export type ProtonSavedChat = Schemas["ProtonConversationResponse"];
type ProtonChatPage = Schemas["PagedResponseOfProtonConversationSummaryResponse"];

const chatsKey = [...protonKey, "chats"] as const;

/** The person's saved chats, most recently used first, optionally by title. */
export function useProtonChats(search: string, enabled = true) {
    return useQuery({
        queryKey: [...chatsKey, "list", search],
        queryFn: async () => (await http.get<ProtonChatPage>("/proton/conversations", { params: { search: search || undefined, pageSize: 50 } })).data,
        enabled,
    });
}

/** One saved chat, as the person saw it. */
export async function fetchProtonChat(id: string) {
    return (await http.get<ProtonSavedChat>(`/proton/conversations/${id}`)).data;
}

/** Something about the person's chats changed: the list is read again. */
export function useRefreshChats() {
    const queryClient = useQueryClient();
    return () => void queryClient.invalidateQueries({ queryKey: chatsKey });
}

export function useRenameChat() {
    const refresh = useRefreshChats();
    return useMutation({
        mutationFn: async ({ id, title }: { id: string; title: string }) => (await http.patch<ProtonChatSummary>(`/proton/conversations/${id}`, { title })).data,
        onSuccess: refresh,
    });
}

/** Deletes one of the person's chats, saved and held, with its words. */
export function useDeleteChat() {
    const refresh = useRefreshChats();
    return useMutation({
        mutationFn: async (id: string) => { await http.delete(`/proton/conversations/${id}`); },
        onSuccess: refresh,
    });
}

export type ProtonSource = Schemas["ProtonSourceResponse"];
export type ProtonBudget = Schemas["ProtonBudgetResponse"];

/** This month's estimated cost against the budget, and where it went: super admins only (proton_budget:manage). */
export function useProtonBudget() {
    return useQuery({
        queryKey: [...protonKey, "budget"],
        queryFn: async () => (await http.get<ProtonBudget>("/proton/budget")).data,
    });
}

/** Adds to this month's budget; the API answers with the budget as it now stands. */
export function useTopUpBudget() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (body: { amountUsd: number; note: string | null }) =>
            (await http.post<ProtonBudget>("/proton/budget/top-ups", body)).data,
        onSuccess: (budget) => {
            queryClient.setQueryData([...protonKey, "budget"], budget);
            void queryClient.invalidateQueries({ queryKey: [...protonKey, "usage"] });
        },
    });
}
