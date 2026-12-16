import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { personas } from "@/test/personas";
import { renderApp } from "@/test/renderApp";
import type { SocialPost } from "./postsApi";
import { livePost, mediaOf, postOf, postsPath, servedOptions, targetOf } from "./postsTestKit";

const maya = personas.socialAdmin;
const boss = personas.superAdmin;

const relit = mediaOf(6, "Facade at dusk (golden hour)", {
    madeFrom: { generationId: 31, kind: "relight", preset: "golden_hour", source: { id: 2, name: "Facade at dusk" }, sourceThumbnailUrl: "/api/content-store/thumbnails/2", byProton: false },
});
const labelOn = { on: true, automatic: true, setBy: null, setAt: null };

/** A saved draft to Instagram with a picture made with AI: its label is on by itself. */
const made = (change: Partial<SocialPost> = {}) => postOf(5, { media: [relit], aiLabel: labelOn, ...change });

/** The AI-label endpoint, answering with the post as the API would after the change, and keeping what it was asked. */
function liveLabel(post: ReturnType<typeof livePost>, statusAfter?: SocialPost["status"]) {
    const asked: unknown[] = [];
    const handler = http.put(`${postsPath}/:id/ai-label`, async ({ request }) => {
        const { on } = await request.json() as { on: boolean | null };
        asked.push(on);
        const current = post.box.post!;
        post.box.post = {
            ...current,
            status: statusAfter ?? current.status,
            aiLabel: on == null ? labelOn : { on, automatic: false, setBy: { id: 7, name: "Maya" }, setAt: "2026-12-15T10:00:00Z" },
            warnings: on === false ? ["The AI label is off, though a picture was made with AI."] : [],
        };
        return HttpResponse.json(post.box.post);
    });
    return { asked, handler };
}

describe("the AI label on a post", () => {
    it("is on by itself for a picture made with AI, and comes off only after the warning", async () => {
        const user = userEvent.setup();
        const post = livePost(made());
        const label = liveLabel(post);
        renderApp("/social/posts/5", maya, servedOptions(), ...post.handlers, label.handler);

        expect(await screen.findByText("AI info shown")).toBeInTheDocument();
        expect(screen.getByText("On, because a picture was made with AI.")).toBeInTheDocument();
        await user.click(screen.getByRole("button", { name: "Remove label" }));
        const warning = await screen.findByRole("dialog", { name: "Remove the AI label?" });
        expect(within(warning).getByText(/Instagram may stop recommending this post, and the whole profile if it happens often/)).toBeInTheDocument();

        await user.click(within(warning).getByRole("button", { name: "Keep it" }));
        expect(label.asked).toEqual([]);

        await user.click(screen.getByRole("button", { name: "Remove label" }));
        await user.click(within(await screen.findByRole("dialog", { name: "Remove the AI label?" })).getByRole("button", { name: "Remove label" }));
        await waitFor(() => expect(label.asked).toEqual([false]));
        expect(await screen.findByText("AI label taken off")).toBeInTheDocument();
        expect(await screen.findByText("No AI label")).toBeInTheDocument();
        expect(screen.getByText("Taken off by Maya.")).toBeInTheDocument();

        // a person's choice can be handed back to the pictures
        await user.click(screen.getByRole("button", { name: "Leave it to the pictures" }));
        await waitFor(() => expect(label.asked).toEqual([false, null]));
        expect(await screen.findByText("AI info shown")).toBeInTheDocument();
    });

    it("can be put on a picture made with AI elsewhere, and says a scheduled post waits for approval again", async () => {
        const user = userEvent.setup();
        const post = livePost(postOf(5, {
            status: "scheduled", scheduledAt: "2099-12-18T07:00:00Z", canEdit: true, canPublish: false, canSchedule: false, canSubmit: true, canWithdraw: true, canDelete: false,
        }));
        const label = liveLabel(post, "awaiting_approval");
        renderApp("/social/posts/5", maya, servedOptions(), ...post.handlers, label.handler);

        expect(await screen.findByText("No AI label")).toBeInTheDocument();
        expect(screen.getByText("Off: nothing in it was made with AI.")).toBeInTheDocument();
        await user.click(screen.getByRole("button", { name: "Add label" }));
        await waitFor(() => expect(label.asked).toEqual([true]));
        expect(await screen.findByText("It waits for approval again.")).toBeInTheDocument();
    });

    it("isn't offered on a post that doesn't go to Instagram", async () => {
        const post = livePost(made({ targets: [targetOf(10, "facebook", "feed")] }));
        renderApp("/social/posts/5", maya, servedOptions(), ...post.handlers);
        expect(await screen.findByRole("button", { name: "Save draft" })).toBeInTheDocument();
        expect(screen.queryByText("AI label on Instagram")).toBeNull();
    });

    it("shows whoever approves it what each picture made with AI was made from, with the label and no way to change it", async () => {
        const post = livePost(made({
            status: "awaiting_approval", canEdit: false, canPublish: true, canSchedule: true, canReturn: true, canSubmit: false, canDelete: false,
            submittedBy: { id: 7, name: "Maya" }, submittedAt: "2026-12-02T11:00:00Z",
        }));
        renderApp("/social/posts/5", boss, ...post.handlers);

        expect(await screen.findByText("Made with AI: Relit (golden hour) from Facade at dusk")).toBeInTheDocument();
        expect(screen.getByText("AI info shown")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Remove label" })).toBeNull();
    });
});
