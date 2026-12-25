import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { P } from "@/app/permissions/codes";
import { personas, withPermissions } from "@/test/personas";
import { renderApp } from "@/test/renderApp";
import type { WebsitePicturesProject } from "../library/libraryApi";
import { liveCalendar, calendarOf } from "../calendar/calendarTestKit";
import { livePost, mediaOf, optionsOf, postOf, refusedFields, servedOptions, summaryOf } from "../posts/postsTestKit";
import { assetOf, libraryOf, servedLibrary } from "../library/libraryTestKit";
import { campaignOf, campaignsOf, liveCampaigns, summaryOfCampaign } from "./campaignsTestKit";

const maya = personas.socialAdmin;
const boss = personas.superAdmin;
// someone given only the right to look
const viewer = withPermissions(personas.designAdmin, { grant: [P.SOCIAL_VIEW] });
const ask = renderApp;

const websiteProjects: WebsitePicturesProject[] = [
    { websiteProjectId: 1, title: "Villa Beirut", pictures: [] },
    { websiteProjectId: 2, title: "Hotel Byblos", pictures: [] },
];
const websitePictures = http.get("/api/social/assets/website-pictures", () => HttpResponse.json(websiteProjects));

describe("the Campaigns page", () => {
    const rows = [
        summaryOfCampaign(3, "Villa Beirut opening", { posts: 4, drafts: 2, waiting: 1, out: 1, byProton: true, brief: "Open house, the pool and the lobby" }),
        summaryOfCampaign(2, "Team stories", { websiteProject: null, project: { id: 40, title: "Tower Hamra", pictureFileId: null }, posts: 1, drafts: 1, createdBy: null }),
        summaryOfCampaign(1, "Nothing yet", { websiteProject: null, brief: null }),
    ];

    it("lists the campaigns as the API gives them, with what each is about and its posts counted in words", async () => {
        ask("/social/campaigns", maya, ...liveCampaigns(campaignsOf(rows)).handlers);
        expect(await screen.findByRole("heading", { name: "Campaigns" })).toBeInTheDocument();
        const list = await screen.findByRole("list", { name: "Campaigns" });
        const items = within(list).getAllByRole("listitem");
        expect(items.map((li) => li.querySelector("strong")?.textContent)).toEqual(["Villa Beirut opening", "Team stories", "Nothing yet"]);

        const first = items[0];
        expect(within(first).getByRole("link")).toHaveAttribute("href", "/social/campaigns/3");
        expect(within(first).getByText(/About Villa Beirut/)).toBeInTheDocument();
        expect(within(first).getByText("Open house, the pool and the lobby")).toBeInTheDocument();
        expect(within(first).getByText("4 posts · 2 drafts · 1 waiting · 1 out")).toBeInTheDocument();
        expect(within(first).getByText("Proton")).toBeInTheDocument();
        expect(within(first).getByText(/Maya · Dec 1, 2026/)).toBeInTheDocument();

        // a system project when there is no website one, one post counted singly, and no Proton mark
        expect(within(items[1]).getByText(/About Tower Hamra/)).toBeInTheDocument();
        expect(within(items[1]).getByText("1 post · 1 draft")).toBeInTheDocument();
        expect(within(items[1]).queryByText("Proton")).toBeNull();
        // about nothing in particular, with no posts
        expect(within(items[2]).queryByText(/About/)).toBeNull();
        expect(within(items[2]).getByText("No posts yet")).toBeInTheDocument();
    });

    it("says there are none, and offers to start one", async () => {
        ask("/social/campaigns", maya, ...liveCampaigns(campaignsOf([])).handlers);
        expect(await screen.findByText("No campaigns yet")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "New campaign" })).toBeInTheDocument();
    });

    it("opens the new campaign form and the permission letter when the address asks, for whoever may", async () => {
        const { unmount } = ask("/social/campaigns?new=1", maya, ...liveCampaigns(campaignsOf([])).handlers, websitePictures);
        expect(await screen.findByRole("dialog", { name: /campaign/i })).toBeInTheDocument();
        unmount();
        ask("/social/campaigns?letter=1", maya, ...liveCampaigns(campaignsOf([])).handlers);
        expect(await screen.findByRole("dialog", { name: /letter/i })).toBeInTheDocument();
    });

    it("opens no form for someone who can only look, whatever the address says", async () => {
        ask("/social/campaigns?new=1", viewer, ...liveCampaigns(campaignsOf(rows, { canManage: false })).handlers);
        expect(await screen.findByText("Villa Beirut opening")).toBeInTheDocument();
        expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("lets someone who can only look read the campaigns, with nothing to write", async () => {
        ask("/social/campaigns", viewer, ...liveCampaigns(campaignsOf(rows, { canManage: false })).handlers);
        expect(await screen.findByText("Villa Beirut opening")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "New campaign" })).toBeNull();
        // and the empty page doesn't promise one
        const { unmount } = ask("/social/campaigns", viewer, ...liveCampaigns(campaignsOf([], { canManage: false })).handlers);
        expect(await screen.findByText("The campaigns the social media team plans will show here.")).toBeInTheDocument();
        unmount();
    });

    it("starts a campaign from the website's published projects, and shows it", async () => {
        const live = liveCampaigns(campaignsOf([]));
        ask("/social/campaigns", maya, ...live.handlers, websitePictures);
        const user = userEvent.setup();
        await user.click(await screen.findByRole("button", { name: "New campaign" }));
        const window = await screen.findByRole("dialog", { name: "New campaign" });

        await user.type(within(window).getByLabelText("Name"), "Hotel Byblos launch");
        await user.type(within(window).getByLabelText("Brief"), "Say who it is for");
        expect(within(window).getByText("17/4000")).toBeInTheDocument();
        await user.click(within(window).getByLabelText("About"));
        await user.click(await screen.findByRole("option", { name: "Hotel Byblos" }));
        // the window is over what it started with: the new campaign is in the list when it is asked again
        live.box.list = campaignsOf([summaryOfCampaign(9, "Hotel Byblos launch", { websiteProject: { id: 2, title: "Hotel Byblos", pictureFileId: null } })]);
        await user.click(within(window).getByRole("button", { name: "Start campaign" }));

        expect(await screen.findByText("Campaign started")).toBeInTheDocument();
        expect(live.box.saved).toEqual([{ method: "POST", body: { name: "Hotel Byblos launch", brief: "Say who it is for", websiteProjectId: 2, projectId: null } }]);
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(await within(await screen.findByRole("list", { name: "Campaigns" })).findByText("Hotel Byblos launch")).toBeInTheDocument();
    });

    it("says a missing or too long name under the field, and shows the API's own refusal there too", async () => {
        const live = liveCampaigns(campaignsOf([]));
        ask("/social/campaigns", maya, ...live.handlers, websitePictures);
        const user = userEvent.setup();
        await user.click(await screen.findByRole("button", { name: "New campaign" }));
        const window = await screen.findByRole("dialog", { name: "New campaign" });

        await user.click(within(window).getByRole("button", { name: "Start campaign" }));
        expect(await within(window).findByText("Enter a name for the campaign.")).toBeInTheDocument();
        expect(live.box.saved).toEqual([]);

        const name = within(window).getByLabelText("Name");
        await user.type(name, "x".repeat(151));
        expect(within(window).getByText("The name can be at most 150 characters.")).toBeInTheDocument();

        await user.clear(name);
        await user.type(name, "Taken");
        live.box.refuse = refusedFields({ name: ["A campaign with this name exists already."] });
        await user.click(within(window).getByRole("button", { name: "Start campaign" }));
        expect(await within(window).findByText("A campaign with this name exists already.")).toBeInTheDocument();
        expect(screen.getByRole("dialog", { name: "New campaign" })).toBeInTheDocument();
    });
});

describe("a campaign's page", () => {
    it("shows its whole brief, what it is about, and its posts in the order the API gives them", async () => {
        const live = liveCampaigns(campaignsOf([]), campaignOf(3, "Villa Beirut opening", { byProton: true }));
        ask("/social/campaigns/3", maya, ...live.handlers);
        expect(await screen.findByRole("heading", { name: "Villa Beirut opening" })).toBeInTheDocument();
        expect(screen.getByText(/About Villa Beirut/)).toBeInTheDocument();
        expect(screen.getByText("Proton")).toBeInTheDocument();
        expect(screen.getByText(/The whole brief, not only its start\./)).toBeInTheDocument();

        const list = screen.getByRole("list", { name: "Posts of this campaign" });
        const rows = within(list).getAllByRole("listitem");
        expect(rows.map((li) => li.querySelector(".post-text")?.textContent)).toEqual(["The pool at dusk", "The lobby"]);
        expect(within(rows[0]).getByRole("link")).toHaveAttribute("href", "/social/posts/21");
        expect(within(rows[0]).getByText("Scheduled")).toBeInTheDocument();
        expect(within(rows[0]).getByText(/Scheduled for Dec 10, 2026/)).toBeInTheDocument();
        expect(within(rows[0]).getByText("Instagram post · waiting")).toBeInTheDocument();
        expect(rows[0].querySelector("img")).toHaveAttribute("src", "/api/content-store/thumbnails/21");
        expect(within(rows[1]).getByText("Draft")).toBeInTheDocument();
        expect(screen.getByRole("link", { name: /New post in this campaign/ })).toHaveAttribute("href", "/social/posts/new?campaign=3");
    });

    it("gives someone who can only look no way to change it", async () => {
        const live = liveCampaigns(campaignsOf([]), campaignOf(3, "Villa Beirut opening", { canManage: false }));
        ask("/social/campaigns/3", viewer, ...live.handlers);
        expect(await screen.findByRole("heading", { name: "Villa Beirut opening" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /Edit/ })).toBeNull();
        expect(screen.queryByRole("button", { name: /Delete/ })).toBeNull();
        expect(screen.queryByRole("link", { name: /New post in this campaign/ })).toBeNull();
        expect(screen.getByText("The lobby")).toBeInTheDocument();
    });

    it("says a campaign has no posts yet", async () => {
        ask("/social/campaigns/3", maya, ...liveCampaigns(campaignsOf([]), campaignOf(3, "Empty", { posts: [], brief: null })).handlers);
        expect(await screen.findByText("No posts in this campaign yet")).toBeInTheDocument();
        expect(screen.getByText("No brief yet.")).toBeInTheDocument();
    });

    it("changes the whole campaign, keeping a project of the system it names", async () => {
        const live = liveCampaigns(campaignsOf([]), campaignOf(3, "Villa Beirut opening", { project: { id: 40, title: "Tower Hamra", pictureFileId: null } }));
        ask("/social/campaigns/3", maya, ...live.handlers, websitePictures);
        const user = userEvent.setup();
        await user.click(await screen.findByRole("button", { name: /Edit/ }));
        const window = await screen.findByRole("dialog", { name: "Edit campaign" });
        const name = within(window).getByLabelText("Name");
        expect(name).toHaveValue("Villa Beirut opening");
        await user.clear(name);
        await user.type(name, "Villa Beirut, week one");
        await user.click(within(window).getByRole("button", { name: "Save" }));

        expect(await screen.findByText("Campaign saved")).toBeInTheDocument();
        expect(live.box.saved).toEqual([{
            method: "PUT", id: 3, body: { name: "Villa Beirut, week one", brief: "Open house, the pool and the lobby.\nThe whole brief, not only its start.", websiteProjectId: 1, projectId: 40 },
        }]);
        expect(await screen.findByRole("heading", { name: "Villa Beirut, week one" })).toBeInTheDocument();
    });

    it("opens the edit form and the links window when the address asks", async () => {
        const live = liveCampaigns(campaignsOf([]), campaignOf(3, "Villa Beirut opening"));
        const { unmount } = ask("/social/campaigns/3?edit=1", maya, ...live.handlers, websitePictures);
        expect(await screen.findByRole("dialog", { name: "Edit campaign" })).toBeInTheDocument();
        unmount();
        ask("/social/campaigns/3?links=1", maya, ...live.handlers);
        expect(await screen.findByRole("dialog", { name: "Link to the website" })).toBeInTheDocument();
    });

    it("asks before deleting, says its posts stay, and goes back to the plan", async () => {
        const live = liveCampaigns(campaignsOf([]), campaignOf(3, "Villa Beirut opening"));
        ask("/social/campaigns/3", maya, ...live.handlers);
        const user = userEvent.setup();
        await user.click(await screen.findByRole("button", { name: /Delete/ }));
        const window = await screen.findByRole("dialog", { name: "Delete Villa Beirut opening?" });
        expect(within(window).getByText("Its posts stay, as posts of no campaign.")).toBeInTheDocument();
        // keeping it changes nothing
        await user.click(within(window).getByRole("button", { name: "Keep it" }));
        expect(live.box.deleted).toEqual([]);
        await user.click(screen.getByRole("button", { name: /Delete/ }));
        await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
        expect(await screen.findByRole("heading", { name: "Campaigns" })).toBeInTheDocument();
        expect(live.box.deleted).toEqual([3]);
        expect(location.pathname).toBe("/social/campaigns");
    });

    describe("moving its scheduled posts back to drafts", () => {
        const withScheduled = (viaProton: boolean) => campaignOf(3, "Villa Beirut opening", {
            posts: [
                summaryOf(21, { caption: "The pool at dusk", status: "scheduled", scheduledAt: "2026-12-10T09:00:00Z", scheduledWithNotice: viaProton }),
                summaryOf(22, { caption: "The lobby", status: "scheduled", scheduledAt: "2026-12-11T09:00:00Z", scheduledWithNotice: viaProton }),
                summaryOf(23, { caption: "The roof", status: "draft", scheduledAt: null }),
            ],
        });
        const note = "Proton scheduled posts in this campaign without an approval. Anyone who manages social media can move them back to drafts.";

        it("asks first, then moves them, says how many and shows the campaign again", async () => {
            const live = liveCampaigns(campaignsOf([]), withScheduled(true));
            ask("/social/campaigns/3", maya, ...live.handlers);
            const user = userEvent.setup();
            expect(await screen.findByText(note)).toBeInTheDocument();
            await user.click(await screen.findByRole("button", { name: "Move 2 scheduled posts back to drafts" }));
            const dialog = await screen.findByRole("dialog", { name: "Move 2 scheduled posts back to drafts?" });
            expect(within(dialog).getByText("They lose their time and become drafts again. Nothing is deleted.")).toBeInTheDocument();
            // keeping them changes nothing
            await user.click(within(dialog).getByRole("button", { name: "Keep them scheduled" }));
            expect(live.box.withdrawn).toEqual([]);

            await user.click(screen.getByRole("button", { name: "Move 2 scheduled posts back to drafts" }));
            await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Move back to drafts" }));
            expect(await screen.findByText("2 posts back in drafts")).toBeInTheDocument();
            expect(live.box.withdrawn).toEqual([3]);
            await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
            // the campaign is read again: nothing of it is scheduled now
            await waitFor(() => expect(screen.queryByRole("button", { name: /scheduled posts? back to drafts/ })).toBeNull());
            expect(screen.queryByText(note)).toBeNull();
        });

        it("says one post singly, and leaves out the note when Proton scheduled none of them", async () => {
            const one = campaignOf(3, "Villa Beirut opening", { posts: [summaryOf(21, { caption: "The pool", status: "scheduled", scheduledAt: "2026-12-10T09:00:00Z" })] });
            ask("/social/campaigns/3", boss, ...liveCampaigns(campaignsOf([]), one).handlers);
            expect(await screen.findByRole("button", { name: "Move 1 scheduled post back to drafts" })).toBeInTheDocument();
            expect(screen.queryByText(note)).toBeNull();
        });

        it("isn't offered when nothing is scheduled", async () => {
            ask("/social/campaigns/3", maya, ...liveCampaigns(campaignsOf([]), campaignOf(3, "Villa Beirut opening", { posts: [summaryOf(22, { caption: "The lobby" })] })).handlers);
            await screen.findByText("The lobby");
            expect(screen.queryByRole("button", { name: /back to drafts/ })).toBeNull();
        });

        it("isn't offered to someone who can't manage social media", async () => {
            ask("/social/campaigns/3", viewer, ...liveCampaigns(campaignsOf([]), withScheduled(true)).handlers);
            await screen.findByText("The pool at dusk");
            expect(screen.queryByRole("button", { name: /back to drafts/ })).toBeNull();
            // the note is for whoever reads the campaign
            expect(screen.getByText(note)).toBeInTheDocument();
        });
    });

    it("shows the usual missing-record page for a campaign that isn't there", async () => {
        ask("/social/campaigns/99", maya, ...liveCampaigns(campaignsOf([])).handlers);
        expect(await screen.findByText("Campaign not found")).toBeInTheDocument();
        expect(screen.getByRole("link", { name: "Back to the campaigns" })).toHaveAttribute("href", "/social/campaigns");
    });
});

describe("a post's campaign", () => {
    const lobby = assetOf(1, "Lobby");
    const pictures = servedLibrary(libraryOf([lobby]));
    const campaigns = campaignsOf([summaryOfCampaign(2, "Villa Beirut opening"), summaryOfCampaign(5, "Team stories")]);

    it("is chosen on a new post and sent with its first save, and only then", async () => {
        const saved = livePost(null);
        saved.box.campaigns = campaigns;
        ask("/social/posts/new", maya, servedOptions(optionsOf()), pictures, ...saved.handlers);
        const user = userEvent.setup();
        await user.click(await screen.findByLabelText("Campaign"));
        expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["None", "Villa Beirut opening", "Team stories"]);
        await user.click(screen.getByRole("option", { name: "Team stories" }));
        await user.type(screen.getByLabelText("Text"), "Hello");
        await user.click(screen.getByRole("button", { name: "Save draft" }));

        await waitFor(() => expect(saved.box.saved).toHaveLength(1));
        expect(saved.box.saved[0]).toMatchObject({ method: "POST", body: { campaignId: 5, caption: "Hello" } });
        expect(saved.box.campaignCalls).toEqual([]);
    });

    it("starts a new post in the campaign its link names", async () => {
        const saved = livePost(null);
        saved.box.campaigns = campaigns;
        ask("/social/posts/new?campaign=2", maya, servedOptions(optionsOf()), pictures, ...saved.handlers);
        const select = await screen.findByLabelText("Campaign");
        await waitFor(() => expect(select).toHaveTextContent("Villa Beirut opening"));
        await userEvent.type(screen.getByLabelText("Text"), "Hello");
        await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
        await waitFor(() => expect(saved.box.saved).toHaveLength(1));
        expect(saved.box.saved[0].body).toMatchObject({ campaignId: 2 });
    });

    it("sends no campaign for a new post that chose none", async () => {
        const saved = livePost(null);
        saved.box.campaigns = campaigns;
        ask("/social/posts/new", maya, servedOptions(optionsOf()), pictures, ...saved.handlers);
        await userEvent.type(await screen.findByLabelText("Text"), "Hello");
        await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
        await waitFor(() => expect(saved.box.saved).toHaveLength(1));
        expect("campaignId" in saved.box.saved[0].body).toBe(false);
    });

    it("is changed at once on a saved post, by its own call, and saving the text doesn't send it", async () => {
        const post = postOf(5, { campaign: { id: 2, name: "Villa Beirut opening" }, media: [mediaOf(1, "Lobby")] });
        const mine = livePost(post);
        mine.box.campaigns = campaigns;
        ask("/social/posts/5", maya, servedOptions(optionsOf()), pictures, ...mine.handlers);
        const user = userEvent.setup();
        const select = await screen.findByLabelText("Campaign");
        expect(select).toHaveTextContent("Villa Beirut opening");

        await user.click(select);
        await user.click(await screen.findByRole("option", { name: "Team stories" }));
        await waitFor(() => expect(mine.box.campaignCalls).toEqual([5]));
        expect(await screen.findByText("Campaign changed")).toBeInTheDocument();
        await waitFor(() => expect(screen.getByLabelText("Campaign")).toHaveTextContent("Team stories"));
        expect(mine.box.saved).toEqual([]);

        // taken out of any campaign
        await user.click(screen.getByLabelText("Campaign"));
        await user.click(await screen.findByRole("option", { name: "None" }));
        await waitFor(() => expect(mine.box.campaignCalls).toEqual([5, null]));
        expect(await screen.findByText("Taken out of its campaign")).toBeInTheDocument();

        // saving the post's text sends none of it
        await user.type(screen.getByLabelText("Text"), "!");
        await user.click(screen.getByRole("button", { name: "Save draft" }));
        await waitFor(() => expect(mine.box.saved).toHaveLength(1));
        expect(mine.box.saved[0].method).toBe("PUT");
        expect("campaignId" in mine.box.saved[0].body).toBe(false);
    });

    it("keeps a campaign that is older than the newest listed as the post's choice", async () => {
        const mine = livePost(postOf(5, { campaign: { id: 77, name: "Old campaign" } }));
        mine.box.campaigns = campaigns;
        ask("/social/posts/5", maya, servedOptions(optionsOf()), pictures, ...mine.handlers);
        expect(await screen.findByLabelText("Campaign")).toHaveTextContent("Old campaign");
    });

    it("is shown on a post that can't be changed, linking to the campaign", async () => {
        const mine = livePost(postOf(5, { status: "published", canEdit: false, canDelete: false, canSubmit: false, canSchedule: false, campaign: { id: 2, name: "Villa Beirut opening" } }));
        ask("/social/posts/5", maya, servedOptions(optionsOf()), pictures, ...mine.handlers);
        const link = await screen.findByRole("link", { name: "Villa Beirut opening" });
        expect(link).toHaveAttribute("href", "/social/campaigns/2");
        expect(screen.getByText(/Campaign:/)).toBeInTheDocument();
    });

    it("is left out of a post with none", async () => {
        const mine = livePost(postOf(5, { status: "published", canEdit: false, canDelete: false, canSubmit: false, canSchedule: false }));
        ask("/social/posts/5", maya, servedOptions(optionsOf()), pictures, ...mine.handlers);
        await screen.findByRole("heading", { name: "Post" });
        expect(screen.queryByText(/Campaign:/)).toBeNull();
    });
});

describe("the ideas above the calendar", () => {
    const ideas = {
        websiteProjects: [
            { websiteProjectId: 1, title: "Villa Beirut", type: "villa", year: 2026, pictures: 6 },
            { websiteProjectId: 2, title: "Hotel Byblos", type: "hotel", year: null, pictures: 2 },
        ],
        holidays: [{ day: "2026-12-25", name: "Christmas Day" }],
    };

    it("names the projects nobody planned posts for and the holidays coming up", async () => {
        const live = liveCalendar(calendarOf([]));
        live.box.ideas = ideas;
        ask("/social/calendar", maya, ...live.handlers);
        const strip = await screen.findByRole("region", { name: "Ideas for posts" });
        expect(within(strip).getByText("Not planned yet:")).toBeInTheDocument();
        expect(within(strip).getByText(/Villa Beirut, Hotel Byblos/)).toBeInTheDocument();
        expect(within(strip).getByText("Coming up:")).toBeInTheDocument();
        expect(within(strip).getByText(/Christmas Day, Fri, Dec 25/)).toBeInTheDocument();
    });

    it("folds away to a line, and opens again", async () => {
        const live = liveCalendar(calendarOf([]));
        live.box.ideas = ideas;
        ask("/social/calendar", maya, ...live.handlers);
        const strip = await screen.findByRole("region", { name: "Ideas for posts" });
        const toggle = within(strip).getByRole("button", { name: "Hide" });
        await userEvent.click(toggle);
        expect(within(strip).getByRole("button", { name: "Show" })).toHaveAttribute("aria-expanded", "false");
        expect(within(strip).getByText("Not planned yet:")).not.toBeVisible();
        await userEvent.click(within(strip).getByRole("button", { name: "Show" }));
        expect(within(strip).getByText("Not planned yet:")).toBeVisible();
    });

    it("says nothing about what it has nothing for, and hides when both lists are empty", async () => {
        const live = liveCalendar(calendarOf([]));
        live.box.ideas = { websiteProjects: [], holidays: ideas.holidays };
        ask("/social/calendar", maya, ...live.handlers);
        const strip = await screen.findByRole("region", { name: "Ideas for posts" });
        expect(within(strip).queryByText("Not planned yet:")).toBeNull();
        expect(within(strip).getByText("Coming up:")).toBeInTheDocument();
    });

    it("is hidden when there is nothing to plan", async () => {
        ask("/social/calendar", maya, ...liveCalendar(calendarOf([])).handlers);
        expect(await screen.findByRole("heading", { name: "Calendar" })).toBeInTheDocument();
        await waitFor(() => expect(screen.getByRole("group", { name: /^(January|February|March|April|May|June|July|August|September|October|November|December) \d{4}$/ })).toBeInTheDocument());
        expect(screen.queryByRole("region", { name: "Ideas for posts" })).toBeNull();
    });

    it("is for everyone who sees the calendar", async () => {
        const live = liveCalendar(calendarOf([], { canManage: false }));
        live.box.ideas = ideas;
        ask("/social/calendar", boss, ...live.handlers);
        expect(await screen.findByRole("region", { name: "Ideas for posts" })).toBeInTheDocument();
    });
});

describe("a campaign's picture", () => {
    it("shows its website project's picture as the cover of its card, and an icon when it has none", async () => {
        const rows = [
            summaryOfCampaign(2, "With a picture", { websiteProject: { id: 1, title: "Villa Beirut", pictureFileId: 42 } }),
            summaryOfCampaign(1, "Without one"),
        ];
        ask("/social/campaigns", maya, ...liveCampaigns(campaignsOf(rows)).handlers);
        const items = within(await screen.findByRole("list", { name: "Campaigns" })).getAllByRole("listitem");
        const img = items[0].querySelector(".campaign-cover img");
        expect(img).toHaveAttribute("src", "/api/public/website/files/42?size=480");
        expect(img).toHaveAttribute("loading", "lazy");
        expect(img).toHaveAttribute("alt", "");
        expect(items[1].querySelector(".campaign-cover img")).toBeNull();
        expect(items[1].querySelector(".campaign-cover svg")).not.toBeNull();
    });

    it("falls back to the icon when the picture doesn't load", async () => {
        ask("/social/campaigns", maya, ...liveCampaigns(campaignsOf([summaryOfCampaign(2, "Broken", { websiteProject: { id: 1, title: "Villa Beirut", pictureFileId: 42 } })])).handlers);
        const item = (await screen.findAllByRole("listitem"))[0];
        const img = item.querySelector(".campaign-cover img") as HTMLImageElement;
        fireEvent.error(img);
        await waitFor(() => expect(item.querySelector(".campaign-cover img")).toBeNull());
        expect(item.querySelector(".campaign-cover svg")).not.toBeNull();
    });

    it("shows a banner beside the brief on the campaign's own page, and an icon when there is no picture", async () => {
        const withPicture = campaignOf(3, "Villa Beirut opening", { websiteProject: { id: 1, title: "Villa Beirut", pictureFileId: 42 } });
        const { unmount } = ask("/social/campaigns/3", maya, ...liveCampaigns(campaignsOf([]), withPicture).handlers);
        const banner = await screen.findByRole("heading", { name: "Villa Beirut opening" }).then(() => document.querySelector(".campaign-banner"));
        await waitFor(() => expect(document.querySelector(".campaign-banner img")).toHaveAttribute("src", "/api/public/website/files/42?size=480"));
        expect(banner).not.toBeNull();
        unmount();

        ask("/social/campaigns/4", maya, ...liveCampaigns(campaignsOf([]), campaignOf(4, "No picture")).handlers);
        await screen.findByRole("heading", { name: "No picture" });
        expect(document.querySelector(".campaign-banner")).not.toBeNull();
        expect(document.querySelector(".campaign-banner img")).toBeNull();
    });
});

describe("finding a campaign", () => {
    const rows = [
        summaryOfCampaign(4, "Villa Beirut opening", { posts: 4, drafts: 2, waiting: 1, byProton: true, brief: "Open house" }),
        summaryOfCampaign(3, "Team stories", { websiteProject: null, project: { id: 40, title: "Tower Hamra", pictureFileId: null }, posts: 1, drafts: 1, brief: "People at work" }),
        summaryOfCampaign(2, "Hotel launch", { websiteProject: { id: 2, title: "Hotel Byblos", pictureFileId: null }, posts: 2, waiting: 2, brief: null }),
        summaryOfCampaign(1, "Nothing yet", { websiteProject: null, brief: null }),
    ];
    const names = () => within(screen.getByRole("list", { name: "Campaigns" })).getAllByRole("listitem").map((li) => li.querySelector("strong")?.textContent);

    it("searches the name, the brief and the project's title", async () => {
        ask("/social/campaigns", maya, ...liveCampaigns(campaignsOf(rows)).handlers);
        await screen.findByRole("list", { name: "Campaigns" });
        const box = screen.getByRole("textbox", { name: "Search campaigns" });
        await userEvent.type(box, "villa");
        expect(names()).toEqual(["Villa Beirut opening"]);
        await userEvent.clear(box);
        await userEvent.type(box, "people at");
        expect(names()).toEqual(["Team stories"]);
        await userEvent.clear(box);
        await userEvent.type(box, "byblos");
        expect(names()).toEqual(["Hotel launch"]);
        await userEvent.clear(box);
        await userEvent.type(box, "tower");
        expect(names()).toEqual(["Team stories"]);
        await userEvent.clear(box);
        await userEvent.type(box, "zzz");
        expect(await screen.findByText("No campaigns match")).toBeInTheDocument();
    });

    it("narrows to the ones with posts waiting, with drafts, or made by Proton", async () => {
        ask("/social/campaigns", maya, ...liveCampaigns(campaignsOf(rows)).handlers);
        await screen.findByRole("list", { name: "Campaigns" });
        const chips = screen.getByRole("group", { name: "Show" });
        expect(within(chips).getAllByRole("button").map((b) => b.textContent)).toEqual(["All", "With posts waiting", "With drafts", "Made by Proton"]);
        await userEvent.click(within(chips).getByRole("button", { name: "With posts waiting" }));
        expect(names()).toEqual(["Villa Beirut opening", "Hotel launch"]);
        await userEvent.click(within(chips).getByRole("button", { name: "With drafts" }));
        expect(names()).toEqual(["Villa Beirut opening", "Team stories"]);
        await userEvent.click(within(chips).getByRole("button", { name: "Made by Proton" }));
        expect(names()).toEqual(["Villa Beirut opening"]);
        await userEvent.click(within(chips).getByRole("button", { name: "All" }));
        expect(names()).toHaveLength(4);
    });
});
