import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { P } from "@/app/permissions/codes";
import { UPLOAD_MS } from "@/shared/files/multipartUpload";
import { personas, withPermissions } from "@/test/personas";
import { renderApp } from "@/test/renderApp";
import { LIBRARY_MS, type SocialAsset, type SocialAssetDetail, type WebsitePicturesProject } from "./libraryApi";
import { assetOf, assetsPath, libraryOf, liveLibrary, servedLibrary } from "./libraryTestKit";
import { resetUploads } from "./uploads";

const maya = personas.socialAdmin;
// someone given only the right to look
const viewer = withPermissions(personas.designAdmin, { grant: [P.SOCIAL_VIEW] });

const lobby = assetOf(1, "Lobby", { source: "website" });
const facade = assetOf(2, "Facade at dusk");
const plan = assetOf(5, "Floor plan", { source: "project" });
const preparing = assetOf(3, "Rooftop", { status: "processing", thumbnailUrl: null, width: null, height: null, deletesOn: null });
const broken = assetOf(4, "Scan", { status: "failed", thumbnailUrl: null, failureNote: "The picture couldn't be read.", width: null, height: null });

const library = libraryOf([lobby, facade, preparing, broken, plan]);

const detailOf = (asset: SocialAsset, change: Partial<SocialAssetDetail> = {}): SocialAssetDetail => ({
    asset, workingUrl: `/api/content-store/previews/${asset.id}`, workingContentType: "image/webp", linksExpireAt: "2099-01-01T00:00:00Z", ...change,
});
const servedDetail = (detail: SocialAssetDetail) => http.get(`${assetsPath}/${detail.asset.id}`, () => HttpResponse.json(detail));

const small = (name = "lobby.jpg") => new File(["abcdef"], name, { type: "image/jpeg" });
const tile = (name: string) => screen.getByRole("button", { name: `Open ${name}` }).closest("li") as HTMLElement;

const waits = { poll: LIBRARY_MS.poll, retry: [...UPLOAD_MS.retry], done: UPLOAD_MS.done };
beforeEach(() => {
    // no waiting between a part's tries, and a finished file leaves the queue at once
    UPLOAD_MS.retry = [0, 0, 0];
    UPLOAD_MS.done = 0;
});
afterEach(() => {
    vi.restoreAllMocks();
    resetUploads();
    LIBRARY_MS.poll = waits.poll;
    UPLOAD_MS.retry = waits.retry;
    UPLOAD_MS.done = waits.done;
});

describe("the library page", () => {
    it("shows ready, preparing and failed pictures as tiles, with what is kept", async () => {
        renderApp("/social/library", maya, servedLibrary(library));
        expect(await screen.findByRole("heading", { name: "Library" })).toBeInTheDocument();
        expect(screen.getByText("The pictures your posts are made from.")).toBeInTheDocument();
        expect(await screen.findByText("5 items · 3.1 MB in storage · media is kept for 365 days")).toBeInTheDocument();

        const ready = tile("Lobby");
        expect(within(ready).getByText("1200 × 800")).toBeInTheDocument();
        expect(within(ready).getByText("Deleted on Mar 3, 2027 unless used")).toBeInTheDocument();
        expect(within(ready).getByText("Website")).toBeInTheDocument();
        expect(ready.querySelector("img")).toHaveAttribute("src", "/api/content-store/thumbnails/1");
        expect(within(tile("Facade at dusk")).queryByText("Website")).toBeNull();
        expect(within(tile("Facade at dusk")).queryByText("Project")).toBeNull();
        // a picture brought in from a project is marked as one, and not as the website's
        expect(within(tile("Floor plan")).getByText("Project")).toBeInTheDocument();
        expect(within(tile("Floor plan")).queryByText("Website")).toBeNull();

        // a picture being prepared can't be opened yet
        const wait = screen.getByText("Rooftop").closest("li") as HTMLElement;
        expect(within(wait).getByText("Preparing…")).toBeInTheDocument();
        expect(within(wait).queryByRole("button", { name: /^Open / })).toBeNull();

        const failed = screen.getByText("Scan").closest("li") as HTMLElement;
        expect(within(failed).getByText("The picture couldn't be read.")).toBeInTheDocument();
        expect(within(failed).getByRole("button", { name: "Remove Scan" })).toBeInTheDocument();
    });

    it("removes a picture that couldn't be prepared", async () => {
        const live = liveLibrary(library);
        const removed: string[] = [];
        renderApp("/social/library", maya, live.handler, http.delete(`${assetsPath}/:id`, ({ params }) => {
            removed.push(String(params.id));
            live.box.library = libraryOf(live.box.library.items.filter((i) => i.id !== 4));
            return new HttpResponse(null, { status: 204 });
        }));
        await userEvent.click(await screen.findByRole("button", { name: "Remove Scan" }));
        await waitFor(() => expect(screen.queryByText("Scan")).toBeNull());
        expect(removed).toEqual(["4"]);
    });

    it("asks again every few seconds while a picture is being prepared, and stops once none is", async () => {
        LIBRARY_MS.poll = 30;
        const live = liveLibrary(libraryOf([facade, preparing]));
        renderApp("/social/library", maya, live.handler);
        expect(await screen.findByText("Preparing…")).toBeInTheDocument();
        await waitFor(() => expect(live.box.asked.length).toBeGreaterThan(2));

        live.box.library = libraryOf([facade, { ...preparing, status: "ready", thumbnailUrl: "/api/content-store/thumbnails/3", width: 800, height: 600 }]);
        expect(await screen.findByRole("button", { name: "Open Rooftop" })).toBeInTheDocument();
        expect(screen.queryByText("Preparing…")).toBeNull();
        await new Promise((resolve) => setTimeout(resolve, 20));
        const settled = live.box.asked.length;
        await new Promise((resolve) => setTimeout(resolve, 150));
        expect(live.box.asked.length).toBe(settled);
    });

    it("sends the search and the source it is asked for, and pages through the list", async () => {
        const live = liveLibrary(libraryOf([lobby], { totalCount: 130 }));
        renderApp("/social/library", maya, live.handler);
        await screen.findByRole("button", { name: "Open Lobby" });
        const last = () => live.box.asked[live.box.asked.length - 1];
        expect(last().get("page")).toBe("1");
        expect(last().get("pageSize")).toBe("60");
        expect(last().has("search")).toBe(false);
        expect(last().has("source")).toBe(false);
        expect(screen.getByText("1–60 of 130")).toBeInTheDocument();

        await userEvent.type(screen.getByLabelText("Search pictures"), "lobby");
        await waitFor(() => expect(last().get("search")).toBe("lobby"));

        const source = screen.getByRole("group", { name: "Source" });
        expect(within(source).getAllByRole("button").map((b) => b.textContent)).toEqual(["All", "Uploaded", "From the website", "From a project", "Made with AI"]);
        await userEvent.click(within(source).getByRole("button", { name: "From the website" }));
        await waitFor(() => expect(last().get("source")).toBe("website"));
        expect(last().get("search")).toBe("lobby");
        await userEvent.click(within(source).getByRole("button", { name: "From a project" }));
        await waitFor(() => expect(last().get("source")).toBe("project"));
        await userEvent.click(within(source).getByRole("button", { name: "Uploaded" }));
        await waitFor(() => expect(last().get("source")).toBe("upload"));

        await userEvent.click(screen.getByRole("button", { name: "Next page" }));
        await waitFor(() => expect(last().get("page")).toBe("2"));
    });

    it("says so when nothing is there, and when nothing matches", async () => {
        const live = liveLibrary(libraryOf([]));
        renderApp("/social/library", maya, live.handler);
        expect(await screen.findByText("No pictures yet")).toBeInTheDocument();
        expect(screen.getByText(/drag them here/)).toBeInTheDocument();

        await userEvent.click(screen.getByRole("button", { name: "Uploaded" }));
        expect(await screen.findByText("No pictures match")).toBeInTheDocument();
    });

    it("says file storage isn't set up, and offers nothing to add", async () => {
        renderApp("/social/library", maya, servedLibrary(libraryOf([facade], { storageReady: false })));
        expect(await screen.findByText(/File storage isn't set up on the server yet, so nothing can be added/)).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Open Facade at dusk" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Add pictures" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Website pictures" })).toBeNull();
    });

    it("lets someone who can only look see the pictures, and nothing to change", async () => {
        renderApp("/social/library?item=1", viewer, servedLibrary(libraryOf([lobby, broken], { canManage: false })),
            servedDetail(detailOf({ ...lobby, note: "Taken at the opening", credit: "Rami Khoury" })));
        const window = await screen.findByRole("dialog", { name: "Lobby" });
        expect(within(window).getByText("Taken at the opening")).toBeInTheDocument();
        expect(within(window).getByText("Rami Khoury")).toBeInTheDocument();
        expect(within(window).queryByRole("textbox")).toBeNull();
        expect(within(window).queryByRole("button", { name: "Save" })).toBeNull();
        expect(within(window).queryByRole("button", { name: "Delete" })).toBeNull();
        // downloading is still theirs
        expect(within(window).getByRole("button", { name: "Download" })).toBeInTheDocument();
        await userEvent.click(within(window).getByRole("button", { name: "Close" }));
        expect(screen.queryByRole("button", { name: "Add pictures" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Website pictures" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Remove Scan" })).toBeNull();
    });

    it("asks for fresh thumbnail links once when a picture fails to load", async () => {
        const live = liveLibrary(libraryOf([lobby]));
        renderApp("/social/library", maya, live.handler);
        const image = (await screen.findByRole("button", { name: "Open Lobby" })).querySelector("img") as HTMLImageElement;
        expect(live.box.asked).toHaveLength(1);
        fireEvent.error(image);
        await waitFor(() => expect(live.box.asked).toHaveLength(2));
        fireEvent.error(image);
        await new Promise((resolve) => setTimeout(resolve, 80));
        expect(live.box.asked).toHaveLength(2);
    });

    it("asks for fresh thumbnail links when they have run out", async () => {
        const live = liveLibrary(libraryOf([lobby], { linksExpireAt: new Date(Date.now() + 60).toISOString() }));
        renderApp("/social/library", maya, live.handler);
        await screen.findByRole("button", { name: "Open Lobby" });
        live.box.library = libraryOf([lobby]);
        await waitFor(() => expect(live.box.asked).toHaveLength(2));
        await new Promise((resolve) => setTimeout(resolve, 80));
        expect(live.box.asked).toHaveLength(2);
    });
});

describe("a picture's window", () => {
    it("opens from a tile and from a link, and closes with its address", async () => {
        const kept = assetOf(2, "Facade at dusk", { hasOriginal: true, uploadedBy: { id: 7, name: "Maya" }, createdAt: "2026-12-01T09:00:00Z", originalBytes: 2_500_000 });
        renderApp("/social/library", maya, servedLibrary(libraryOf([lobby, kept])), servedDetail(detailOf(kept)));
        await userEvent.click(await screen.findByRole("button", { name: "Open Facade at dusk" }));
        const window = await screen.findByRole("dialog", { name: "Facade at dusk" });
        expect(location.search).toBe("?item=2");
        expect(within(window).getByRole("img", { name: "Facade at dusk" })).toHaveAttribute("src", "/api/content-store/previews/2");
        expect(within(window).getByText("Maya")).toBeInTheDocument();
        expect(within(window).getByText("Dec 1, 2026")).toBeInTheDocument();
        expect(within(window).getByText("1200 × 800 px")).toBeInTheDocument();
        expect(within(window).getByText("2.4 MB")).toBeInTheDocument();
        expect(within(window).getByText("Kept")).toBeInTheDocument();
        expect(within(window).getByText("Mar 3, 2027 unless used")).toBeInTheDocument();

        await userEvent.click(within(window).getByRole("button", { name: "Close" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(location.search).toBe("");
    });

    it("saves the name, note and credit, all three at once", async () => {
        const sent: unknown[] = [];
        renderApp("/social/library?item=1", maya, servedLibrary(libraryOf([lobby])), servedDetail(detailOf(lobby)),
            http.put(`${assetsPath}/1`, async ({ request }) => {
                const body = await request.json() as Record<string, string>;
                sent.push(body);
                return HttpResponse.json({ ...lobby, ...body });
            }));
        const user = userEvent.setup();
        const window = await screen.findByRole("dialog", { name: "Lobby" });
        const name = within(window).getByLabelText("Name");
        await user.clear(name);
        await user.type(name, "Lobby at night");
        await user.type(within(window).getByLabelText("Note"), "For the opening post");
        await user.type(within(window).getByLabelText("Credit"), "Rami Khoury");
        await user.click(within(window).getByRole("button", { name: "Save" }));

        expect(await screen.findByText("Picture saved")).toBeInTheDocument();
        expect(sent).toEqual([{ name: "Lobby at night", note: "For the opening post", credit: "Rami Khoury" }]);
        // the window and the page follow the new name
        expect(await screen.findByRole("dialog", { name: "Lobby at night" })).toBeInTheDocument();
    });

    it("clears a note by sending it empty", async () => {
        const sent: unknown[] = [];
        renderApp("/social/library?item=1", maya, servedLibrary(libraryOf([lobby])), servedDetail(detailOf({ ...lobby, note: "Old note", credit: "Rami Khoury" })),
            http.put(`${assetsPath}/1`, async ({ request }) => {
                const body = await request.json() as Record<string, string>;
                sent.push(body);
                return HttpResponse.json({ ...lobby, note: null, credit: "Rami Khoury" });
            }));
        const user = userEvent.setup();
        const window = await screen.findByRole("dialog", { name: "Lobby" });
        expect(within(window).getByLabelText("Note")).toHaveValue("Old note");
        await user.clear(within(window).getByLabelText("Note"));
        await user.click(within(window).getByRole("button", { name: "Save" }));
        await waitFor(() => expect(sent).toHaveLength(1));
        expect(sent[0]).toEqual({ name: "Lobby", note: "", credit: "Rami Khoury" });
    });

    it("shows what is wrong next to the field as it is typed, and sends nothing until it is right", async () => {
        const sent: unknown[] = [];
        renderApp("/social/library?item=1", maya, servedLibrary(libraryOf([lobby])), servedDetail(detailOf(lobby)),
            http.put(`${assetsPath}/1`, async ({ request }) => {
                sent.push(await request.json());
                return HttpResponse.json(lobby);
            }));
        const user = userEvent.setup();
        const window = await screen.findByRole("dialog", { name: "Lobby" });
        const name = within(window).getByLabelText("Name");
        const note = within(window).getByLabelText("Note");
        await user.clear(name);
        // left empty: said once the person leaves the field
        await user.tab();
        expect(await within(window).findByText("Enter a name for the picture.")).toBeInTheDocument();
        expect(within(window).getByText("0/500")).toBeInTheDocument();

        fireEvent.change(note, { target: { value: "n".repeat(501) } });
        fireEvent.change(within(window).getByLabelText("Credit"), { target: { value: "c".repeat(151) } });
        await user.click(within(window).getByRole("button", { name: "Save" }));
        expect(within(window).getByText("The note can be at most 500 characters.")).toBeInTheDocument();
        expect(within(window).getByText("The credit can be at most 150 characters.")).toBeInTheDocument();
        expect(within(window).getByText("501/500")).toBeInTheDocument();

        fireEvent.change(name, { target: { value: "x".repeat(201) } });
        expect(within(window).getByText("The name can be at most 200 characters.")).toBeInTheDocument();
        expect(within(window).queryByText("Enter a name for the picture.")).toBeNull();

        // fixed as it is typed
        fireEvent.change(name, { target: { value: "Lobby" } });
        fireEvent.change(note, { target: { value: "Short" } });
        fireEvent.change(within(window).getByLabelText("Credit"), { target: { value: "Rami" } });
        await waitFor(() => expect(within(window).queryByRole("alert")).toBeNull());
        expect(sent).toEqual([]);
    });

    it("shows the API's own refusal under its field until the field is edited", async () => {
        renderApp("/social/library?item=1", maya, servedLibrary(libraryOf([lobby])), servedDetail(detailOf(lobby)),
            http.put(`${assetsPath}/1`, () => HttpResponse.json(
                { type: "validation", code: "validation_failed", message: "Invalid.", errors: { credit: ["Credits can't contain links."] } }, { status: 400 })));
        const user = userEvent.setup();
        const window = await screen.findByRole("dialog", { name: "Lobby" });
        await user.type(within(window).getByLabelText("Credit"), "https://example.com");
        await user.click(within(window).getByRole("button", { name: "Save" }));
        expect(await within(window).findByText("Credits can't contain links.")).toBeInTheDocument();

        await user.type(within(window).getByLabelText("Credit"), "x");
        await waitFor(() => expect(within(window).queryByText("Credits can't contain links.")).toBeNull());
    });

    it("downloads the working copy, and the original while one is kept, through short-lived links", async () => {
        const kept = assetOf(1, "Lobby", { hasOriginal: true });
        const followed: { href: string; download: string }[] = [];
        vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
            followed.push({ href: this.getAttribute("href") ?? "", download: this.download });
        });
        const asked: string[] = [];
        renderApp("/social/library?item=1", maya, servedLibrary(libraryOf([kept])), servedDetail(detailOf(kept)),
            http.get(`${assetsPath}/1/link`, ({ request }) => {
                const original = new URL(request.url).searchParams.get("original");
                asked.push(String(original));
                return HttpResponse.json({ url: `/api/content-store/objects/1?original=${original}`, expiresAt: "2026-12-03T10:00:00Z" });
            }));
        const window = await screen.findByRole("dialog", { name: "Lobby" });
        await userEvent.click(within(window).getByRole("button", { name: "Download" }));
        await waitFor(() => expect(followed).toHaveLength(1));
        await userEvent.click(within(window).getByRole("button", { name: "Download original" }));
        await waitFor(() => expect(followed).toHaveLength(2));
        expect(asked).toEqual(["false", "true"]);
        expect(followed[0]).toEqual({ href: "/api/content-store/objects/1?original=false", download: "Lobby" });
        expect(followed[1].href).toBe("/api/content-store/objects/1?original=true");
    });

    it("offers no original download when none is kept", async () => {
        renderApp("/social/library?item=1", maya, servedLibrary(libraryOf([lobby])), servedDetail(detailOf(lobby)));
        const window = await screen.findByRole("dialog", { name: "Lobby" });
        expect(within(window).getByText("Not kept: only the working copy is")).toBeInTheDocument();
        expect(within(window).queryByRole("button", { name: "Download original" })).toBeNull();
    });

    it("asks for the working copy again, once, when it fails to load", async () => {
        let asked = 0;
        renderApp("/social/library?item=1", maya, servedLibrary(libraryOf([lobby])),
            http.get(`${assetsPath}/1`, () => { asked++; return HttpResponse.json(detailOf(lobby)); }));
        const image = await screen.findByRole("img", { name: "Lobby" });
        expect(asked).toBe(1);
        fireEvent.error(image);
        await waitFor(() => expect(asked).toBe(2));
        fireEvent.error(await screen.findByRole("img", { name: "Lobby" }));
        await new Promise((resolve) => setTimeout(resolve, 80));
        expect(asked).toBe(2);
    });

    it("deletes a picture only after a confirmation that names it", async () => {
        const live = liveLibrary(libraryOf([lobby, facade]));
        const removed: string[] = [];
        renderApp("/social/library?item=1", maya, live.handler, servedDetail(detailOf(lobby)),
            http.delete(`${assetsPath}/1`, () => {
                removed.push("1");
                live.box.library = libraryOf([facade]);
                return new HttpResponse(null, { status: 204 });
            }));
        const user = userEvent.setup();
        const window = await screen.findByRole("dialog", { name: "Lobby" });
        await user.click(within(window).getByRole("button", { name: "Delete" }));
        const confirm = await screen.findByRole("dialog", { name: "Delete Lobby?" });
        expect(within(confirm).getByText(/go for everyone/)).toBeInTheDocument();

        // keeping it sends nothing
        await user.click(within(confirm).getByRole("button", { name: "Keep it" }));
        expect(screen.queryByRole("dialog", { name: "Delete Lobby?" })).toBeNull();
        expect(removed).toEqual([]);

        await user.click(within(window).getByRole("button", { name: "Delete" }));
        await user.click(within(await screen.findByRole("dialog", { name: "Delete Lobby?" })).getByRole("button", { name: "Delete" }));
        expect(await screen.findByText("Picture deleted")).toBeInTheDocument();
        expect(removed).toEqual(["1"]);
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        await waitFor(() => expect(screen.queryByRole("button", { name: "Open Lobby" })).toBeNull());
        expect(location.search).toBe("");
    });
});

describe("a picture that is in a post", () => {
    const used = assetOf(5, "Villa render", { inUse: true, deletesOn: null });

    it("says so on its tile instead of when it will be deleted", async () => {
        renderApp("/social/library", maya, servedLibrary(libraryOf([used, facade])));
        const inPost = (await screen.findByRole("button", { name: "Open Villa render" })).closest("li") as HTMLElement;
        expect(within(inPost).getByText("In a post")).toBeInTheDocument();
        expect(within(inPost).queryByText(/Deleted on/)).toBeNull();
        expect(within(tile("Facade at dusk")).getByText("Deleted on Mar 3, 2027 unless used")).toBeInTheDocument();
    });

    it("can't be deleted from its window until it is taken out of the post", async () => {
        renderApp("/social/library?item=5", maya, servedLibrary(libraryOf([used])), servedDetail(detailOf(used)));
        const window = await screen.findByRole("dialog", { name: "Villa render" });
        expect(within(window).getByRole("button", { name: "Delete" })).toBeDisabled();
        expect(within(window).getByText("It is in a post that hasn't gone out. Take it out of the post first.")).toBeInTheDocument();
        expect(within(window).getByText("In a post")).toBeInTheDocument();
    });

    it("shows the API's answer when it still refuses the delete", async () => {
        // the list was read before a post took the picture
        const stale = assetOf(6, "Late pick");
        renderApp("/social/library?item=6", maya, servedLibrary(libraryOf([stale])), servedDetail(detailOf(stale)),
            http.delete(`${assetsPath}/6`, () => HttpResponse.json({ type: "unprocessable", code: "social_asset_in_use", message: "A post that hasn't gone out uses this picture." }, { status: 422 })));
        const window = await screen.findByRole("dialog", { name: "Late pick" });
        await userEvent.click(within(window).getByRole("button", { name: "Delete" }));
        await userEvent.click(within(await screen.findByRole("dialog", { name: "Delete Late pick?" })).getByRole("button", { name: "Delete" }));
        expect(await screen.findByText("A post that hasn't gone out uses this picture.")).toBeInTheDocument();
    });
});

describe("adding pictures", () => {
    /** The mock of one upload to the library: two parts of four bytes, sent to relative part links. */
    function uploadApi(live: ReturnType<typeof liveLibrary>, added: SocialAsset) {
        const log = { started: [] as Record<string, unknown>[], asked: [] as number[][], puts: [] as string[], completes: 0 };
        const handlers = [
            http.post(`${assetsPath}/uploads`, async ({ request }) => {
                log.started.push((await request.json()) as Record<string, unknown>);
                return HttpResponse.json({ uploadId: 9, partSize: 4, partCount: 2 }, { status: 201 });
            }),
            http.post(`${assetsPath}/uploads/:uploadId/parts`, async ({ request }) => {
                const { partNumbers } = (await request.json()) as { partNumbers: number[] };
                log.asked.push(partNumbers);
                return HttpResponse.json({
                    parts: partNumbers.map((n) => ({ partNumber: n, url: `/api/content-store/parts/p${n}` })), expiresAt: "2026-12-03T10:00:00Z",
                });
            }),
            http.put("/api/content-store/parts/:part", ({ params }) => { log.puts.push(String(params.part)); return new HttpResponse(null, { status: 200 }); }),
            http.post(`${assetsPath}/uploads/:uploadId/complete`, () => {
                log.completes++;
                live.box.library = libraryOf([added, ...live.box.library.items]);
                return HttpResponse.json(added, { status: 201 });
            }),
        ];
        return { log, handlers };
    }

    it("sends a picture in parts, and its tile appears as being prepared", async () => {
        LIBRARY_MS.poll = 60_000;
        const live = liveLibrary(libraryOf([facade]));
        const added = assetOf(8, "lobby.jpg", { status: "processing", thumbnailUrl: null, width: null, height: null, deletesOn: null });
        const api = uploadApi(live, added);
        renderApp("/social/library", maya, live.handler, ...api.handlers);
        const chooser = await screen.findByLabelText("Pictures to add");
        expect(chooser).toHaveAttribute("accept", ".jpg,.jpeg,.png,.webp");
        expect(chooser).toHaveAttribute("multiple");
        await userEvent.upload(chooser, small());

        expect(await screen.findByText("Preparing…")).toBeInTheDocument();
        expect(screen.getByText("lobby.jpg")).toBeInTheDocument();
        expect(api.log.started).toHaveLength(1);
        expect(api.log.started[0]).toMatchObject({ fileName: "lobby.jpg", size: 6 });
        expect(typeof api.log.started[0].clientToken).toBe("string");
        expect(api.log.asked).toEqual([[1, 2]]);
        expect(api.log.puts.sort()).toEqual(["p1", "p2"]);
        expect(api.log.completes).toBe(1);
        await waitFor(() => expect(screen.queryByRole("list", { name: "Uploads" })).toBeNull());
    });

    it("sends pictures dropped on the library", async () => {
        const live = liveLibrary(libraryOf([facade]));
        const api = uploadApi(live, assetOf(8, "lobby.jpg", { status: "processing", thumbnailUrl: null }));
        renderApp("/social/library", maya, live.handler, ...api.handlers);
        await screen.findByRole("button", { name: "Open Facade at dusk" });
        const zone = document.querySelector(".pc-drop") as HTMLElement;
        fireEvent.drop(zone, { dataTransfer: { files: [small()], types: ["Files"] } });
        await waitFor(() => expect(api.log.completes).toBe(1));
        expect(api.log.started[0]).toMatchObject({ fileName: "lobby.jpg" });
    });

    it("refuses a file that isn't a JPEG, PNG or WebP picture before anything is sent", async () => {
        const live = liveLibrary(libraryOf([facade]));
        const api = uploadApi(live, assetOf(8, "x.jpg"));
        renderApp("/social/library", maya, live.handler, ...api.handlers);
        const user = userEvent.setup({ applyAccept: false });
        await user.upload(await screen.findByLabelText("Pictures to add"), new File(["MZ"], "setup.exe"));

        const row = (await screen.findByText("setup.exe")).closest("li") as HTMLElement;
        expect(within(row).getByText("The library takes JPEG, PNG and WebP pictures.")).toBeInTheDocument();
        expect(within(row).queryByRole("button", { name: "Retry" })).toBeNull();
        expect(api.log.started).toEqual([]);
        await user.click(within(row).getByRole("button", { name: "Dismiss" }));
        expect(screen.queryByRole("list", { name: "Uploads" })).toBeNull();
    });

    it("refuses a picture over the size the API takes", async () => {
        const live = liveLibrary(libraryOf([facade]));
        const api = uploadApi(live, assetOf(8, "x.jpg"));
        renderApp("/social/library", maya, live.handler, ...api.handlers);
        const huge = new File(["x"], "huge.png", { type: "image/png" });
        Object.defineProperty(huge, "size", { value: 70 * 1024 * 1024 });
        await userEvent.upload(await screen.findByLabelText("Pictures to add"), huge);
        const row = (await screen.findByText("huge.png")).closest("li") as HTMLElement;
        expect(within(row).getByText("A picture can be at most 64 MB.")).toBeInTheDocument();
        expect(api.log.started).toEqual([]);
    });

    it("shows what the API says when a picture's content isn't what its name said, with no retry", async () => {
        const live = liveLibrary(libraryOf([facade]));
        const api = uploadApi(live, assetOf(8, "x.jpg"));
        renderApp("/social/library", maya, live.handler,
            http.post(`${assetsPath}/uploads/:uploadId/complete`, () => HttpResponse.json(
                { type: "business_rule", code: "social_file_content_mismatch", message: "That file isn't a real picture.", errors: null }, { status: 400 })),
            ...api.handlers);
        await userEvent.upload(await screen.findByLabelText("Pictures to add"), small("fake.jpg"));
        const row = (await screen.findByText("fake.jpg")).closest("li") as HTMLElement;
        expect(await within(row).findByText("That file isn't a real picture.")).toBeInTheDocument();
        expect(within(row).queryByRole("button", { name: "Retry" })).toBeNull();
    });

    it("sends the parts the storage is missing again, once, when the API finds it incomplete", async () => {
        const live = liveLibrary(libraryOf([facade]));
        const added = assetOf(8, "lobby.jpg", { status: "processing", thumbnailUrl: null });
        const api = uploadApi(live, added);
        let completes = 0;
        renderApp("/social/library", maya, live.handler,
            http.post(`${assetsPath}/uploads/:uploadId/complete`, () => {
                if (++completes === 1) {
                    return HttpResponse.json({ type: "conflict", code: "social_upload_incomplete", message: "Some parts are missing.", errors: null }, { status: 409 });
                }
                live.box.library = libraryOf([added, facade]);
                return HttpResponse.json(added, { status: 201 });
            }),
            ...api.handlers);
        await userEvent.upload(await screen.findByLabelText("Pictures to add"), small());
        expect(await screen.findByText("Preparing…")).toBeInTheDocument();
        expect(completes).toBe(2);
    });

    it("starts a picture again from scratch, once, when the API ended its upload", async () => {
        const live = liveLibrary(libraryOf([facade]));
        const added = assetOf(8, "lobby.jpg", { status: "processing", thumbnailUrl: null });
        const api = uploadApi(live, added);
        let attempts = 0;
        renderApp("/social/library", maya, live.handler,
            http.post(`${assetsPath}/uploads/:uploadId/complete`, () => {
                if (++attempts === 1) return HttpResponse.json({ type: "conflict", code: "social_upload_ended", message: "That upload ended.", errors: null }, { status: 409 });
                live.box.library = libraryOf([added, facade]);
                return HttpResponse.json(added, { status: 201 });
            }),
            ...api.handlers);
        await userEvent.upload(await screen.findByLabelText("Pictures to add"), small());
        expect(await screen.findByText("Preparing…")).toBeInTheDocument();
        expect(api.log.started).toHaveLength(2);
        expect(api.log.started[0].clientToken).not.toBe(api.log.started[1].clientToken);
    });
});

describe("website pictures", () => {
    const projects: WebsitePicturesProject[] = [
        {
            websiteProjectId: 1, title: "Villa Beirut", pictures: [
                { fileId: 60, kind: "card", alt: null, imported: false },
                { fileId: 61, kind: "gallery", alt: "The pool at dusk", imported: false },
                { fileId: 62, kind: "page", alt: null, imported: true },
            ],
        },
        { websiteProjectId: 2, title: "Hotel Byblos", pictures: [{ fileId: 70, kind: "concept", alt: null, imported: false }] },
    ];
    const pictureFiles = http.get("/api/files/:id", () => new HttpResponse(new Blob(["x"], { type: "image/jpeg" })));
    const websitePictures = (list: WebsitePicturesProject[]) => http.get(`${assetsPath}/website-pictures`, () => HttpResponse.json(list));

    it("lists each published project's pictures, with the ones already in the library ticked and disabled", async () => {
        renderApp("/social/library", maya, servedLibrary(libraryOf([])), websitePictures(projects), pictureFiles);
        await userEvent.click(await screen.findByRole("button", { name: "Website pictures" }));
        const window = await screen.findByRole("dialog", { name: "Website pictures" });

        const villa = await within(window).findByRole("region", { name: "Villa Beirut" });
        expect(within(window).getByRole("region", { name: "Hotel Byblos" })).toBeInTheDocument();
        const imported = within(villa).getByRole("checkbox", { name: "Villa Beirut: Page picture" });
        expect(imported).toBeChecked();
        expect(imported).toBeDisabled();
        expect(within(villa).getByText("In the library")).toBeInTheDocument();
        expect(within(villa).getByRole("checkbox", { name: "Villa Beirut: Card picture" })).not.toBeChecked();
        expect(within(villa).getByRole("checkbox", { name: "Villa Beirut: The pool at dusk" })).toBeEnabled();
        expect(within(window).getByRole("button", { name: "Bring in 0 pictures" })).toBeDisabled();
    });

    it("brings in the pictures ticked, says how many, and the grid shows them", async () => {
        const live = liveLibrary(libraryOf([]));
        const sent: unknown[] = [];
        renderApp("/social/library", maya, live.handler, websitePictures(projects), pictureFiles,
            http.post(`${assetsPath}/website-pictures/import`, async ({ request }) => {
                sent.push(await request.json());
                const added = [assetOf(11, "Villa Beirut", { source: "website" }), assetOf(12, "Hotel Byblos", { source: "website" })];
                live.box.library = libraryOf(added);
                return HttpResponse.json(added, { status: 201 });
            }));
        const user = userEvent.setup();
        await user.click(await screen.findByRole("button", { name: "Website pictures" }));
        const window = await screen.findByRole("dialog", { name: "Website pictures" });
        await user.click(await within(window).findByRole("checkbox", { name: "Villa Beirut: Card picture" }));
        await user.click(within(window).getByRole("checkbox", { name: "Hotel Byblos: Concept picture" }));
        await user.click(within(window).getByRole("button", { name: "Bring in 2 pictures" }));

        expect(await screen.findByText("2 pictures brought in")).toBeInTheDocument();
        expect(sent).toEqual([{ fileIds: [60, 70] }]);
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(await screen.findByRole("button", { name: "Open Villa Beirut" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Open Hotel Byblos" })).toBeInTheDocument();
    });

    it("stops at 50 pictures and says so", async () => {
        const many: WebsitePicturesProject[] = [{
            websiteProjectId: 1, title: "Gallery", pictures: Array.from({ length: 52 }, (_, i) => ({ fileId: 100 + i, kind: "gallery", alt: `Picture ${i + 1}`, imported: false })),
        }];
        renderApp("/social/library", maya, servedLibrary(libraryOf([])), websitePictures(many), pictureFiles);
        await userEvent.click(await screen.findByRole("button", { name: "Website pictures" }));
        const window = await screen.findByRole("dialog", { name: "Website pictures" });
        const boxes = await within(window).findAllByRole("checkbox");
        for (const box of boxes.slice(0, 50)) fireEvent.click(box);

        expect(within(window).getByRole("button", { name: "Bring in 50 pictures" })).toBeEnabled();
        expect(within(window).getByText("You can bring in at most 50 pictures at a time.")).toBeInTheDocument();
        expect(boxes[50]).toBeDisabled();
        expect(boxes[0]).toBeEnabled();
        // taking one off frees the limit
        fireEvent.click(boxes[0]);
        expect(boxes[50]).toBeEnabled();
    });

    it("says so when no website project is published", async () => {
        renderApp("/social/library", maya, servedLibrary(libraryOf([])), websitePictures([]));
        await userEvent.click(await screen.findByRole("button", { name: "Website pictures" }));
        expect(await screen.findByText("No website project is published")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Bring in 0 pictures" })).toBeDisabled();
    });
});
