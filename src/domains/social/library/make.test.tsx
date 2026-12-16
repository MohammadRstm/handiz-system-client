import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { P } from "@/app/permissions/codes";
import { personas, withPermissions } from "@/test/personas";
import { renderApp } from "@/test/renderApp";
import type { SocialAsset, SocialGeneration, SocialGenerationEstimate, SocialGenerations, SocialPrompt } from "./libraryApi";
import { assetOf, assetsPath, libraryOf, servedLibrary } from "./libraryTestKit";

const maya = personas.socialAdmin;
const viewer = withPermissions(personas.designAdmin, { grant: [P.SOCIAL_VIEW] });
const generationsPath = "/api/social/generations";
const promptsPath = "/api/social/prompts";

const facade = assetOf(2, "Facade at dusk");
const lobby = assetOf(1, "Lobby");
const relit = assetOf(6, "Facade at dusk (golden hour)", {
    source: "generated",
    madeFrom: { generationId: 31, kind: "relight", preset: "golden_hour", source: { id: 2, name: "Facade at dusk" }, sourceThumbnailUrl: "/api/content-store/thumbnails/2", byProton: false },
});

const generationsOf = (items: SocialGeneration[] = [], change: Partial<SocialGenerations> = {}): SocialGenerations => ({
    items, available: true, canMake: true, month: { usedUsd: 3.2, capUsd: 50 },
    kinds: [
        { kind: "animate", isVideo: true, takesTwoPictures: false, presets: ["push_in", "orbit", "pan", "rise", "gentle_life"] },
        { kind: "transition", isVideo: true, takesTwoPictures: true, presets: ["smooth", "day_to_night", "empty_to_furnished"] },
        { kind: "relight", isVideo: false, takesTwoPictures: false, presets: ["golden_hour", "dusk", "night", "overcast", "rain"] },
        { kind: "stage", isVideo: false, takesTwoPictures: false, presets: ["contemporary", "warm_minimal", "classic", "mediterranean"] },
    ],
    durations: [5, 10],
    ...change,
});

const jobOf = (id: number, change: Partial<SocialGeneration> = {}): SocialGeneration => ({
    id, kind: "animate", status: "running", source: { id: 2, name: "Facade at dusk" }, second: null, preset: "orbit", durationSeconds: 5, note: null, prompt: null,
    resultAssetId: null, error: null, requestedBy: { id: 7, name: "Maya" }, byProton: false, createdAt: "2026-12-15T09:00:00Z", finishedAt: null,
    estimateUsd: 0.56, costUsd: 0, ...change,
});

const detailOf = (asset: SocialAsset) => ({ asset, workingUrl: `/api/content-store/previews/${asset.id}`, workingContentType: "image/webp", linksExpireAt: "2099-01-01T00:00:00Z" });
const servedDetail = (asset: SocialAsset) => http.get(`${assetsPath}/${asset.id}`, () => HttpResponse.json(detailOf(asset)));

/** Higgsfield set up: the list, the price of each choice (a video by its length), and every job asked for kept. */
function liveHiggsfield(generations = generationsOf(), price = (seconds: string | null): SocialGenerationEstimate => ({
    usd: seconds ? Number(seconds) * 0.112 : 0.05, month: { usedUsd: 3.2, capUsd: 50 }, fits: true,
})) {
    const box = { made: [] as Record<string, unknown>[], asked: [] as string[] };
    const handlers = [
        http.get(generationsPath, () => HttpResponse.json(generations)),
        http.get(`${generationsPath}/estimate`, ({ request }) => {
            const params = new URL(request.url).searchParams;
            box.asked.push(params.toString());
            return HttpResponse.json(price(params.get("durationSeconds")));
        }),
        http.post(generationsPath, async ({ request }) => {
            const body = await request.json() as Record<string, unknown>;
            box.made.push(body);
            return HttpResponse.json(jobOf(40, { status: "queued" }), { status: 201 });
        }),
    ];
    return { box, handlers };
}

describe("making media with Higgsfield", () => {
    it("asks for another light on a picture, with its price and the month's spending first", async () => {
        const user = userEvent.setup();
        const higgsfield = liveHiggsfield();
        renderApp("/social/library?item=2", maya, servedLibrary(libraryOf([lobby, facade])), servedDetail(facade), ...higgsfield.handlers);

        await user.click(await screen.findByRole("button", { name: "Make with Higgsfield" }));
        const window = await screen.findByRole("dialog", { name: "Make with Higgsfield" });
        expect(await within(window).findByText("About $0.56 · $3.20 of $50.00 spent this month")).toBeInTheDocument();

        await user.click(within(window).getByRole("button", { name: "Another light" }));
        expect(await within(window).findByText("About $0.05 · $3.20 of $50.00 spent this month")).toBeInTheDocument();
        expect(within(window).queryByText("Length")).toBeNull();
        await user.type(within(window).getByLabelText("Note to Higgsfield"), "  The pool lights on ");
        await user.click(within(window).getByRole("button", { name: "Make it" }));

        await waitFor(() => expect(higgsfield.box.made).toHaveLength(1));
        expect(higgsfield.box.made[0]).toEqual({ kind: "relight", sourceAssetId: 2, secondAssetId: null, preset: "golden_hour", durationSeconds: null, note: "The pool lights on", prompt: null });
        // a video's price is asked with its length, a picture's without; asking again after it is made is the month's spending changing
        expect([...new Set(higgsfield.box.asked)]).toEqual(["kind=animate&durationSeconds=5", "kind=relight"]);
        expect(await screen.findByText("Being made")).toBeInTheDocument();
        await waitFor(() => expect(screen.queryByRole("dialog", { name: "Make with Higgsfield" })).toBeNull());
    });

    it("needs the picture a transition ends on, says which to pick for each preset, and sends its length", async () => {
        const user = userEvent.setup();
        const higgsfield = liveHiggsfield();
        renderApp("/social/library?item=2", maya, servedLibrary(libraryOf([lobby, facade])), servedDetail(facade), ...higgsfield.handlers);

        await user.click(await screen.findByRole("button", { name: "Make with Higgsfield" }));
        const window = await screen.findByRole("dialog", { name: "Make with Higgsfield" });
        await user.click(within(window).getByRole("button", { name: "From one picture to another" }));
        expect(within(window).getByText(/taken from about the same place, or Higgsfield invents/)).toBeInTheDocument();
        await user.click(within(window).getByLabelText("Camera"));
        await user.click(await screen.findByRole("option", { name: "Day to night" }));
        expect(within(window).getByText("Pick this picture's dusk or night version: make it with Another light first.")).toBeInTheDocument();
        await user.click(within(window).getByRole("button", { name: "10 seconds" }));
        await user.click(within(window).getByRole("button", { name: "Make it" }));
        expect(await within(window).findByText("Pick the picture it ends on.")).toBeInTheDocument();
        expect(higgsfield.box.made).toEqual([]);

        await user.click(within(window).getByLabelText("The picture it ends on"));
        await user.click(await screen.findByRole("option", { name: "Lobby" }));
        await user.click(within(window).getByRole("button", { name: "Make it" }));
        await waitFor(() => expect(higgsfield.box.made).toHaveLength(1));
        expect(higgsfield.box.made[0]).toMatchObject({ kind: "transition", sourceAssetId: 2, secondAssetId: 1, preset: "day_to_night", durationSeconds: 10 });
    });

    it("makes from the person's own prompt in place of a preset and the note, and saves nothing by itself", async () => {
        const user = userEvent.setup();
        const higgsfield = liveHiggsfield();
        const saves: unknown[] = [];
        renderApp("/social/library?item=2", maya, servedLibrary(libraryOf([lobby, facade])), servedDetail(facade), ...higgsfield.handlers,
            http.get(promptsPath, () => HttpResponse.json([])),
            http.post(promptsPath, async ({ request }) => { saves.push(await request.json()); return HttpResponse.json({}, { status: 201 }); }));

        await user.click(await screen.findByRole("button", { name: "Make with Higgsfield" }));
        const window = await screen.findByRole("dialog", { name: "Make with Higgsfield" });
        await user.click(within(window).getByRole("button", { name: "Another light" }));
        await user.click(within(window).getByLabelText("Light"));
        await user.click(await screen.findByRole("option", { name: "Your own prompt" }));
        expect(within(window).queryByLabelText("Note to Higgsfield")).toBeNull();
        expect(within(window).getByText("Hourline adds a line that keeps the building exactly as it is, and no people, text or logos.")).toBeInTheDocument();
        // nobody has saved one for this recipe yet
        expect(within(window).queryByLabelText("Start from a saved prompt")).toBeNull();

        await user.click(within(window).getByRole("button", { name: "Make it" }));
        expect(await within(window).findByText("Write your prompt.")).toBeInTheDocument();
        await user.type(within(window).getByLabelText("Your prompt"), " Moonlight, the pool lit from below. ");
        await user.click(within(window).getByRole("button", { name: "Make it" }));

        await waitFor(() => expect(higgsfield.box.made).toHaveLength(1));
        expect(higgsfield.box.made[0]).toEqual({
            kind: "relight", sourceAssetId: 2, secondAssetId: null, preset: "own", durationSeconds: null, note: null, prompt: "Moonlight, the pool lit from below.",
        });
        expect(saves).toEqual([]);
    });

    it("saves a prompt by name only when asked, starts from a saved one, changes it and deletes it", async () => {
        const user = userEvent.setup();
        const higgsfield = liveHiggsfield();
        const moonlit: SocialPrompt = {
            id: 4, kind: "relight", name: "Moonlit pool", text: "Moonlight, the pool lit from below.", createdBy: { id: 9, name: "Rami" },
            createdAt: "2026-12-15T09:00:00Z", updatedAt: null,
        };
        const calls: { method: string; url: string; body?: unknown }[] = [];
        renderApp("/social/library?item=2", maya, servedLibrary(libraryOf([lobby, facade])), servedDetail(facade), ...higgsfield.handlers,
            http.get(promptsPath, ({ request }) => HttpResponse.json(new URL(request.url).searchParams.get("kind") === "relight" ? [moonlit] : [])),
            http.post(promptsPath, async ({ request }) => {
                const body = await request.json() as { name: string; text: string };
                calls.push({ method: "POST", url: request.url, body });
                return body.name === "Moonlit pool"
                    ? HttpResponse.json({ status: 409, code: "social_prompt_name_taken", message: "There is already a saved prompt with this name for this recipe." }, { status: 409 })
                    : HttpResponse.json({ ...moonlit, id: 5, ...body }, { status: 201 });
            }),
            http.put(`${promptsPath}/4`, async ({ request }) => {
                const body = await request.json() as { name: string; text: string };
                calls.push({ method: "PUT", url: request.url, body });
                return HttpResponse.json({ ...moonlit, ...body, updatedAt: "2026-12-15T10:00:00Z" });
            }),
            http.delete(`${promptsPath}/4`, ({ request }) => { calls.push({ method: "DELETE", url: request.url }); return new HttpResponse(null, { status: 204 }); }));

        await user.click(await screen.findByRole("button", { name: "Make with Higgsfield" }));
        const window = await screen.findByRole("dialog", { name: "Make with Higgsfield" });
        await user.click(within(window).getByRole("button", { name: "Another light" }));
        await user.click(within(window).getByLabelText("Light"));
        await user.click(await screen.findByRole("option", { name: "Your own prompt" }));

        // picking a saved one fills the prompt, which can still be changed
        await user.click(await within(window).findByLabelText("Start from a saved prompt"));
        await user.click(await screen.findByRole("option", { name: "Moonlit pool" }));
        const prompt = within(window).getByLabelText("Your prompt");
        expect(prompt).toHaveValue("Moonlight, the pool lit from below.");
        expect(within(window).queryByRole("button", { name: 'Save changes to "Moonlit pool"' })).toBeNull();
        await user.type(prompt, " Mist on the water.");
        await user.click(within(window).getByRole("button", { name: 'Save changes to "Moonlit pool"' }));
        await waitFor(() => expect(calls).toHaveLength(1));
        expect(calls[0]).toMatchObject({ method: "PUT", body: { name: "Moonlit pool", text: "Moonlight, the pool lit from below. Mist on the water." } });

        // saved as a new one under a name its recipe doesn't have yet
        await user.click(within(window).getByRole("button", { name: "Save to reuse" }));
        await user.click(within(window).getByRole("button", { name: "Save" }));
        expect(await within(window).findByText("Give the prompt a name.")).toBeInTheDocument();
        await user.type(within(window).getByLabelText("Name it"), "Moonlit pool");
        await user.click(within(window).getByRole("button", { name: "Save" }));
        expect(await within(window).findByText("There is already a saved prompt with this name for this recipe.")).toBeInTheDocument();
        await user.clear(within(window).getByLabelText("Name it"));
        await user.type(within(window).getByLabelText("Name it"), "Misty pool");
        await user.click(within(window).getByRole("button", { name: "Save" }));
        await waitFor(() => expect(calls.filter((c) => c.method === "POST")).toHaveLength(2));
        expect(calls.at(-1)).toMatchObject({ body: { kind: "relight", name: "Misty pool", text: "Moonlight, the pool lit from below. Mist on the water." } });
        expect(await screen.findByText('"Misty pool" saved')).toBeInTheDocument();

        // deleting asks first
        await user.click(within(window).getByLabelText("Start from a saved prompt"));
        await user.click(await screen.findByRole("option", { name: "Moonlit pool" }));
        await user.click(within(window).getByRole("button", { name: 'Delete "Moonlit pool"' }));
        expect(within(window).getByText('Delete "Moonlit pool" for everyone? Media already made from it keeps its prompt.')).toBeInTheDocument();
        await user.click(within(window).getByRole("button", { name: "Delete" }));
        await waitFor(() => expect(calls.at(-1)?.method).toBe("DELETE"));
        // nothing was made along the way
        expect(higgsfield.box.made).toEqual([]);
    });

    it("won't ask for what would pass the month's cap", async () => {
        const user = userEvent.setup();
        const higgsfield = liveHiggsfield(generationsOf(), () => ({ usd: 1.12, month: { usedUsd: 49.5, capUsd: 50 }, fits: false }));
        renderApp("/social/library?item=2", maya, servedLibrary(libraryOf([lobby, facade])), servedDetail(facade), ...higgsfield.handlers);

        await user.click(await screen.findByRole("button", { name: "Make with Higgsfield" }));
        const window = await screen.findByRole("dialog", { name: "Make with Higgsfield" });
        expect(await within(window).findByText(/It costs about \$1\.12, which would pass this month's cap: \$49\.50 of \$50\.00 spent this month/)).toBeInTheDocument();
        expect(within(window).getByRole("button", { name: "Make it" })).toBeDisabled();
    });

    it("offers nothing to make while Higgsfield isn't set up", async () => {
        renderApp("/social/library?item=2", maya, servedLibrary(libraryOf([lobby, facade])), servedDetail(facade));
        expect(await screen.findByRole("button", { name: "Download" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Make with Higgsfield" })).toBeNull();
    });

    it("offers nothing to make to someone who only looks", async () => {
        renderApp("/social/library?item=2", viewer, servedLibrary(libraryOf([lobby, facade], { canManage: false })), servedDetail(facade),
            http.get(generationsPath, () => HttpResponse.json(generationsOf([], { canMake: false, month: null }))));
        expect(await screen.findByRole("button", { name: "Download" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Make with Higgsfield" })).toBeNull();
    });

    it("marks what was made with AI and says what it was made from", async () => {
        renderApp("/social/library?item=6", maya, servedLibrary(libraryOf([relit, facade])), servedDetail(relit));

        const tile = (await screen.findByRole("button", { name: "Open Facade at dusk (golden hour)" })).closest("li") as HTMLElement;
        expect(within(tile).getByText("Made with AI")).toBeInTheDocument();
        const window = await screen.findByRole("dialog", { name: "Facade at dusk (golden hour)" });
        expect(within(window).getByText("Relit (golden hour) from Facade at dusk")).toBeInTheDocument();
    });

    it("shows what is being made, and why what wasn't made failed", async () => {
        const failed = jobOf(32, { kind: "stage", preset: "classic", status: "refused", error: "Higgsfield's moderation refused the pictures or what it made. Nothing was charged.", finishedAt: new Date().toISOString() });
        const old = jobOf(30, { kind: "relight", preset: "dusk", status: "failed", error: "Old failure", finishedAt: "2026-01-01T00:00:00Z" });
        renderApp("/social/library", maya, servedLibrary(libraryOf([facade])), ...liveHiggsfield(generationsOf([jobOf(33), failed, old])).handlers);

        const making = await screen.findByRole("list", { name: "Made with Higgsfield" });
        expect(within(making).getByText("A short video of Facade at dusk · Orbit")).toBeInTheDocument();
        expect(within(making).getByText("Being made…")).toBeInTheDocument();
        expect(within(making).getByText("A room furnished of Facade at dusk · Classic")).toBeInTheDocument();
        expect(within(making).getByText("Higgsfield's moderation refused the pictures or what it made. Nothing was charged.")).toBeInTheDocument();
        expect(within(making).queryByText("Old failure")).toBeNull();
    });
});
