import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { P } from "@/app/permissions/codes";
import { personas, withPermissions } from "@/test/personas";
import { renderApp } from "@/test/renderApp";
import { livePost, postOf, servedOptions, targetOf } from "../posts/postsTestKit";
import { cardOf, campaignsOf, contentOf, findingsOf, liveAnalytics, outcomesOf, overviewOf, paidOf } from "./analyticsTestKit";
import { fmtChange, fmtFigure, presetRange } from "./figures";

const maya = personas.socialAdmin;
const boss = personas.superAdmin;
// someone who may see the area, and not how the posts do
const viewer = withPermissions(personas.designAdmin, { grant: [P.SOCIAL_VIEW] });

// Thursday 10 December 2026, 10 AM in Beirut
beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T08:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("the figures' formatting", () => {
    it("shows a figure the platform didn't give as a dash, never as 0", () => {
        expect(fmtFigure(null)).toBe("–");
        expect(fmtFigure(0)).toBe("0");
        expect(fmtFigure(12345)).toBe("12,345");
    });

    it("signs a change in followers", () => {
        expect(fmtChange(12)).toBe("+12");
        expect(fmtChange(-3)).toBe("−3");
        expect(fmtChange(0)).toBe("0");
        expect(fmtChange(null)).toBe("");
    });
});

describe("the Analytics workspace's Overview", () => {
    it("shows each account's figures beside the span before, as the API gives them, and never adds the platforms together", async () => {
        const live = liveAnalytics();
        renderApp("/social/analytics", maya, ...live.handlers);
        expect(await screen.findByRole("heading", { name: "Analytics" })).toBeInTheDocument();

        // the last 28 days, ending today, for both platforms
        const asked = presetRange(28);
        await waitFor(() => expect(live.box.asked[0]).toEqual({ tab: "overview", ...asked, platform: null }));
        expect(asked).toEqual({ from: "2026-11-13", to: "2026-12-10" });
        expect(await screen.findByText(/Figures read 3 minutes ago · the platforms' own can be 48 hours behind/)).toBeInTheDocument();

        const instagram = await screen.findByRole("group", { name: "Instagram idindetails" });
        expect(instagram.querySelector('svg[data-platform="instagram"]')).not.toBeNull();
        const kpis = [...instagram.querySelectorAll(".kpi")].map((k) => k.textContent);
        expect(kpis[0]).toContain("Followers5,400+12 vs the 28 days before");
        // no count of people for the span, so the average day is shown and named
        expect(kpis[1]).toContain("Average daily reach");
        expect(kpis[1]).toContain("1,900+25% vs the 28 days before");
        expect(kpis[2]).toContain("41,000−8.9% vs the 28 days before");
        expect(kpis[3]).toContain("Interactions");
        expect(kpis[4]).toContain("8.33%");
        expect(kpis[4]).toContain("From 6 posts · Early signal");
        expect(kpis[5]).toContain("Posts out5+1 vs the 28 days before");
        // followers by day, from the days they were read
        expect(within(instagram).getByRole("img", { name: "Followers of idindetails by day" })).toBeInTheDocument();

        // Facebook: its own count of people is plain Reach; what wasn't given is a dash, never 0; one reading draws no chart
        const facebook = screen.getByRole("group", { name: "Facebook ID InDetails" });
        const fb = [...facebook.querySelectorAll(".kpi")].map((k) => k.textContent);
        expect(fb[0]).toContain("800−3 vs the 28 days before");
        expect(fb[1]).toContain("Reach");
        expect(fb[1]).not.toContain("Average daily reach");
        expect(fb[1]).toContain("3,100Nothing to compare with yet");
        expect(fb[2]).toContain("Views–");
        expect(fb[4]).toContain("Interaction rate–");
        expect(fb[4]).not.toContain("From");
        expect(within(facebook).queryByRole("img")).toBeNull();
        expect(within(facebook).getByText(/The chart draws once followers have been read on two days/)).toBeInTheDocument();
    });

    it("shows the best and the weakest post against their usual, each opening its post", async () => {
        renderApp("/social/analytics", maya, ...liveAnalytics().handlers);
        const section = await screen.findByRole("region", { name: "Best and weakest post" });
        const best = within(section).getByRole("link", { name: "Best: Post number 1" });
        expect(best).toHaveAttribute("href", "/social/posts/1");
        expect(best).toHaveTextContent("Instagram post");
        expect(best).toHaveTextContent("1,200 reach");
        expect(best).toHaveTextContent("8.33% interaction rate");
        expect(best).toHaveTextContent("×1.8Above its usual");
        expect(best.querySelector("img")).toHaveAttribute("src", "/api/content-store/thumbnails/1");
        expect(within(section).getByRole("link", { name: "Weakest: A quiet one" })).toHaveTextContent("×0.5Below its usual");
    });

    it("leaves the section out while no post can be compared", async () => {
        renderApp("/social/analytics", maya, ...liveAnalytics({ overview: overviewOf({ best: null, weakest: null }) }).handlers);
        await screen.findByRole("group", { name: "Instagram idindetails" });
        expect(screen.queryByRole("region", { name: "Best and weakest post" })).toBeNull();
    });

    it("says how old the figures are in the line under the tabs, with no warning across the page", async () => {
        renderApp("/social/analytics", maya, ...liveAnalytics({ overview: overviewOf({ stale: true, lastReadAt: new Date(Date.now() - 4 * 86_400_000).toISOString() }) }).handlers);
        expect(await screen.findByText(/Figures read 4 days ago/)).toBeInTheDocument();
        expect(screen.queryByText(/last read more than two days ago/)).toBeNull();
    });

    it("asks the API for the span and the platform that were chosen", async () => {
        const live = liveAnalytics();
        renderApp("/social/analytics", maya, ...live.handlers);
        await screen.findByRole("group", { name: "Instagram idindetails" });

        await userEvent.click(screen.getByRole("tab", { name: "7 days" }));
        await waitFor(() => expect(live.box.asked.at(-1)).toMatchObject({ from: "2026-12-04", to: "2026-12-10" }));
        await userEvent.click(screen.getByRole("tab", { name: "90 days" }));
        await waitFor(() => expect(live.box.asked.at(-1)).toMatchObject({ from: "2026-09-12", to: "2026-12-10" }));
        await userEvent.click(screen.getByRole("button", { name: "Instagram" }));
        await waitFor(() => expect(live.box.asked.at(-1)).toMatchObject({ from: "2026-09-12", platform: "instagram" }));

        // a custom span starts from the one being looked at, and a day typed moves its start
        await userEvent.click(screen.getByRole("tab", { name: "Custom" }));
        const from = screen.getByLabelText("From");
        await userEvent.clear(from);
        await userEvent.type(from, "Nov 1, 2026");
        await userEvent.tab();
        await waitFor(() => expect(live.box.asked.at(-1)).toEqual({ tab: "overview", from: "2026-11-01", to: "2026-12-10", platform: "instagram" }));
    });

    it("says the connection isn't set up, with a link to Accounts and no figures", async () => {
        renderApp("/social/analytics", maya, ...liveAnalytics({ overview: overviewOf({ configured: false, lastReadAt: null, platforms: [], best: null, weakest: null }) }).handlers);
        expect(await screen.findByText("Facebook and Instagram aren't connected yet")).toBeInTheDocument();
        expect(screen.getByRole("link", { name: "Open Accounts" })).toHaveAttribute("href", "/social/accounts");
        expect(screen.queryByRole("button", { name: "Refresh" })).toBeNull();
        expect(screen.queryByRole("group", { name: /Instagram/ })).toBeNull();
    });

    it("says no figures have been read yet, with Refresh to read them", async () => {
        const live = liveAnalytics({ overview: overviewOf({ lastReadAt: null, platforms: [], best: null, weakest: null }) });
        renderApp("/social/analytics", maya, ...live.handlers);
        expect(await screen.findByText("No figures have been read yet")).toBeInTheDocument();
        expect(screen.getAllByRole("button", { name: "Refresh" })).toHaveLength(1);

        live.box.overview = overviewOf();
        await userEvent.click(screen.getByRole("button", { name: "Refresh" }));
        expect(await screen.findByRole("group", { name: "Instagram idindetails" })).toBeInTheDocument();
        expect(live.box.refreshed).toBe(1);
    });

    it("reads the figures now, says how many were read and asks for the page's figures again", async () => {
        const live = liveAnalytics();
        renderApp("/social/analytics", maya, ...live.handlers);
        await screen.findByRole("group", { name: "Instagram idindetails" });
        const before = live.box.asked.length;
        await userEvent.click(screen.getByRole("button", { name: "Refresh" }));
        expect(await screen.findByText("Read the figures of 4 accounts and posts")).toBeInTheDocument();
        expect(live.box.refreshed).toBe(1);
        await waitFor(() => expect(live.box.asked.length).toBeGreaterThan(before));
    });

    it("shows the API's own words when the figures were read a moment ago", async () => {
        const live = liveAnalytics();
        live.box.refuse = { status: 422, body: { type: "unprocessable", code: "social_figures_just_read", message: "The figures were read a few minutes ago. Try again later." } };
        renderApp("/social/analytics", maya, ...live.handlers);
        await screen.findByRole("group", { name: "Instagram idindetails" });
        await userEvent.click(screen.getByRole("button", { name: "Refresh" }));
        expect(await screen.findByText("The figures were read a few minutes ago. Try again later.")).toBeInTheDocument();
        expect(screen.queryByText(/Read the figures of/)).toBeNull();
    });

    it("asks for fresh thumbnail links once when a picture fails to load", async () => {
        const live = liveAnalytics();
        renderApp("/social/analytics", maya, ...live.handlers);
        const image = (await screen.findByRole("region", { name: "Best and weakest post" })).querySelector("img") as HTMLImageElement;
        expect(live.box.asked).toHaveLength(1);
        fireEvent.error(image);
        await waitFor(() => expect(live.box.asked).toHaveLength(2));
    });

    it("is open to a super admin", async () => {
        renderApp("/social/analytics", boss, ...liveAnalytics().handlers);
        expect(await screen.findByRole("group", { name: "Instagram idindetails" })).toBeInTheDocument();
    });

    it("is refused to someone who may see social media but not how it does, and asks for nothing", async () => {
        const live = liveAnalytics();
        renderApp("/social/analytics/content", viewer, ...live.handlers);
        expect(await screen.findByText("You don't have access to this page")).toBeInTheDocument();
        expect(live.box.asked).toHaveLength(0);
    });
});

describe("the Analytics workspace's Content", () => {
    it("opens from its tab and asks only for what it shows", async () => {
        const live = liveAnalytics();
        renderApp("/social/analytics", maya, ...live.handlers);
        await screen.findByRole("group", { name: "Instagram idindetails" });
        await userEvent.click(screen.getByRole("tab", { name: "Content" }));
        expect(await screen.findByText("By format")).toBeInTheDocument();
        expect(live.box.asked.map((a) => a.tab)).toEqual(["overview", "content"]);
    });

    it("compares formats and pillars platform by platform, with the posts behind each, and names what has too few", async () => {
        renderApp("/social/analytics/content", maya, ...liveAnalytics().handlers);
        const instagram = await screen.findByRole("group", { name: "By format, Instagram" });
        // the strongest first, by the API's own median
        const bars = [...instagram.querySelectorAll(".rb")].map((b) => b.textContent);
        expect(bars).toHaveLength(2);
        expect(bars[0]).toContain("Reel · 15 posts · Reliable");
        expect(bars[0]).toContain("4,100");
        expect(bars[1]).toContain("Picture · 6 posts · Early signal");
        expect(bars[1]).toContain("1,200");

        // two posts are not a finding: no bar, and what it still needs
        const facebook = screen.getByRole("group", { name: "By format, Facebook" });
        expect(facebook.querySelector(".rb")).toBeNull();
        expect(facebook).toHaveTextContent("Picture: 3 posts out, 2 that can be compared. Needs 3 more.");
        const pillars = screen.getByRole("group", { name: "By pillar, Instagram" });
        expect(pillars.querySelectorAll(".rb")).toHaveLength(1);
        expect(pillars).toHaveTextContent("Projects · 8 posts · Early signal");
        expect(pillars).toHaveTextContent("No pillar: 2 posts out, 2 that can be compared. Needs 3 more.");

        // the other measure, as the API gives it
        await userEvent.click(screen.getByRole("tab", { name: "Interaction rate" }));
        const rates = [...instagram.querySelectorAll(".rb")].map((b) => b.textContent);
        expect(rates[0]).toContain("Picture");
        expect(rates[0]).toContain("8.33%");
        expect(rates[1]).toContain("5.20%");
    });

    it("shows each post as a card against its usual, strongest first, and orders and filters them", async () => {
        renderApp("/social/analytics/content", maya, ...liveAnalytics().handlers);
        const list = await screen.findByRole("list", { name: "Posts" });
        const names = () => within(list).getAllByRole("link").map((l) => l.getAttribute("aria-label"));
        // those with nothing to compare go last, in the API's order
        expect(names()).toEqual(["Post number 1", "A quiet one", "Fresh off the press", "Post number 3"]);

        const fresh = within(list).getByRole("link", { name: "Fresh off the press" });
        expect(fresh).toHaveTextContent("Not read yet");
        expect(fresh).toHaveTextContent("Still settling");
        // Facebook gave no reach: a dash and no rate, never 0
        const story = within(list).getByRole("link", { name: "Post number 3" });
        expect(story).toHaveTextContent("– reach");
        expect(story).toHaveTextContent("– interaction rate");
        expect(story).toHaveTextContent("No comparison yet");
        expect(story).toHaveTextContent("Facebook story");

        await userEvent.click(screen.getByRole("tab", { name: "Weakest" }));
        expect(names().slice(0, 2)).toEqual(["A quiet one", "Post number 1"]);
        await userEvent.click(screen.getByRole("tab", { name: "Newest" }));
        expect(names()).toEqual(["Post number 1", "Fresh off the press", "Post number 3", "A quiet one"]);

        await userEvent.click(screen.getByRole("button", { name: "Reel" }));
        expect(names()).toEqual(["A quiet one"]);
        await userEvent.click(screen.getByRole("button", { name: "Studio" }));
        expect(screen.getByText("No post matches.")).toBeInTheDocument();
    });

    it("marks a boosted post instead of judging it", async () => {
        renderApp("/social/analytics/content", maya, ...liveAnalytics({ content: contentOf({ posts: [cardOf(1, { boosted: true, standing: "unknown", againstUsual: null })] }) }).handlers);
        const card = await screen.findByRole("link", { name: "Post number 1" });
        expect(card).toHaveTextContent("Boosted");
        expect(card).not.toHaveTextContent("No comparison yet");
    });

    it("says when nothing went out", async () => {
        renderApp("/social/analytics/content", maya, ...liveAnalytics({ content: contentOf({ formats: [], pillars: [], posts: [] }) }).handlers);
        expect(await screen.findByText("Nothing went out in this period.")).toBeInTheDocument();
    });
});

describe("the Analytics workspace's Audience", () => {
    it("shows where an audience is and how old, with the API's shares, and switches between the audiences", async () => {
        const live = liveAnalytics();
        renderApp("/social/analytics/audience", maya, ...live.handlers);
        const instagram = await screen.findByRole("group", { name: "Instagram idindetails" });
        expect(live.box.asked.map((a) => a.tab)).toEqual(["audience"]);
        expect(instagram).toHaveTextContent("As of Dec 7; read again from Dec 14.");

        // a country's name from its code; a key that isn't a code stays as given
        const countries = within(instagram).getByRole("group", { name: "Countries" });
        const bars = [...countries.querySelectorAll(".rb")].map((b) => b.textContent);
        expect(bars[0]).toContain("Lebanon · 72%");
        expect(bars[0]).toContain("3,600");
        expect(bars[1]).toContain("United Arab Emirates · 18%");
        expect(bars[2]).toContain("Other · 10%");
        expect(within(instagram).getByRole("group", { name: "Cities" })).toHaveTextContent("Beirut, Lebanon · 63%");
        expect(within(instagram).getByRole("img", { name: "Ages of the followers of idindetails" })).toBeInTheDocument();

        // the people reached are somewhere else; with no ages given the page says so
        await userEvent.click(within(instagram).getByRole("tab", { name: "Reached" }));
        expect(within(instagram).getByRole("group", { name: "Countries" })).toHaveTextContent("Saudi Arabia · 40%");
        expect(within(instagram).queryByRole("group", { name: "Cities" })).toBeNull();
        expect(within(instagram).getByText("Instagram gives no ages for this audience.")).toBeInTheDocument();
    });

    it("sets followers against non-followers, a dash for a side the platform didn't give", async () => {
        renderApp("/social/analytics/audience", maya, ...liveAnalytics().handlers);
        const instagram = await screen.findByRole("group", { name: "Instagram idindetails" });
        const reach = within(instagram).getByRole("group", { name: "Average daily reach" });
        expect(reach).toHaveTextContent("700 followers");
        expect(reach).toHaveTextContent("1,200 non-followers");
        expect(reach).toHaveTextContent("63% were not followers");
        const views = within(instagram).getByRole("group", { name: "Views" });
        expect(views).toHaveTextContent("– followers");
        expect(views).not.toHaveTextContent("were not followers");
        expect(within(instagram).getByRole("img", { name: "Reach of idindetails by day, followers and non-followers" })).toBeInTheDocument();
        const kinds = within(instagram).getByRole("group", { name: "Views by kind of content" });
        expect(kinds).toHaveTextContent("Reels · 58%");
        expect(kinds).toHaveTextContent("Posts · 42%");
    });

    it("says what an account still needs before its audience can be described", async () => {
        renderApp("/social/analytics/audience", maya, ...liveAnalytics().handlers);
        const facebook = await screen.findByRole("group", { name: "Facebook ID InDetails" });
        expect(facebook).toHaveTextContent("Facebook describes an audience only from 100 followers. This account has 64.");
        expect(within(facebook).queryByText("Discovery")).toBeNull();
    });
});

describe("the Analytics workspace's Publishing", () => {
    it("shows the windows the API recommends, with the posts behind each, and says when there are none", async () => {
        const live = liveAnalytics();
        renderApp("/social/analytics/publishing", maya, ...live.handlers);
        const instagram = await screen.findByRole("group", { name: "Instagram idindetails" });
        expect(live.box.asked.map((a) => a.tab)).toEqual(["publishing"]);
        const windows = within(instagram).getByRole("list", { name: "Recommended windows on Instagram" });
        expect(within(windows).getAllByRole("listitem").map((l) => l.textContent)).toEqual(["Thursday, 18:00–21:00×1.6 the usual reach15 posts · Reliable"]);
        expect(within(instagram).getByRole("link", { name: "Open the Calendar" })).toHaveAttribute("href", "/social/calendar");

        const facebook = screen.getByRole("group", { name: "Facebook ID InDetails" });
        expect(facebook).toHaveTextContent("Not enough posts yet to recommend a time.");
        expect(facebook).toHaveTextContent("2 of this account's posts can be compared so far.");
        expect(within(facebook).queryByRole("link", { name: "Open the Calendar" })).toBeNull();
        expect(screen.getByText(/stand on everything that went out from Dec 10, 2025 to Dec 10, 2026/)).toBeInTheDocument();
    });

    it("draws each block of hours as the API judged it, and a block with too few posts as its count, never a finding", async () => {
        renderApp("/social/analytics/publishing", maya, ...liveAnalytics().handlers);
        const grid = await screen.findByRole("table", { name: "When posts on Instagram did well" });
        const rows = within(grid).getAllByRole("row");
        expect(rows).toHaveLength(8);
        expect(within(rows[0]).getAllByRole("columnheader").map((c) => c.textContent)).toEqual(["", "00", "03", "06", "09", "12", "15", "18", "21"]);
        const cells = (day: string) => within(within(grid).getByRole("row", { name: new RegExp(`^${day}`) })).getAllByRole("cell");
        const thursday = cells("Thu")[6];
        expect(thursday).toHaveTextContent("×1.6");
        expect(thursday).toHaveClass("above");
        expect(thursday).toHaveAttribute("title", "Thursday, 18:00–21:00: ×1.6 the usual reach · 15 posts · Reliable");
        expect(cells("Tue")[4]).toHaveClass("below");
        // two posts that did well are still two posts
        const sunday = cells("Sun")[3];
        expect(sunday).toHaveTextContent("2");
        expect(sunday).toHaveClass("thin");
        expect(sunday).not.toHaveTextContent("×");
        expect(cells("Mon")[0]).toHaveTextContent("");
    });

    it("shows how steadily the account posted, a dash where there is no gap to measure", async () => {
        renderApp("/social/analytics/publishing", maya, ...liveAnalytics().handlers);
        const instagram = await screen.findByRole("group", { name: "Instagram idindetails" });
        const kpis = [...instagram.querySelectorAll(".kpi")].map((k) => k.textContent);
        expect(kpis[0]).toContain("Posts out9");
        expect(kpis[1]).toContain("Posts a week2.3");
        expect(kpis[2]).toContain("6 days");
        expect(within(instagram).getByRole("img", { name: "Posts a week on Instagram" })).toBeInTheDocument();
        const facebook = [...screen.getByRole("group", { name: "Facebook ID InDetails" }).querySelectorAll(".kpi")].map((k) => k.textContent);
        expect(facebook[2]).toContain("Longest gap–");
    });
});

describe("the Overview's findings", () => {
    it("shows the first finding, and the rest grouped as the API marks them in a window behind \"Show all\"", async () => {
        renderApp("/social/analytics", maya, ...liveAnalytics().handlers);
        // the panel holds one finding at a time, good news first, and the dots pick another
        const shown = await screen.findByRole("list", { name: "Findings" });
        expect(within(shown).getAllByRole("listitem")).toHaveLength(1);
        expect(shown).toHaveTextContent("On Instagram, reels reach 3.4 times what pictures do.");
        expect(screen.getByRole("button", { name: "Finding 1 of 3" })).toHaveAttribute("aria-current", "true");
        await userEvent.click(screen.getByRole("button", { name: "Finding 3 of 3" }));
        expect(await screen.findByRole("region", { name: "Needs a look" })).toHaveTextContent("Instagram's average daily reach is down 25%");

        await userEvent.click(screen.getByRole("button", { name: "Show all 3 findings" }));
        const dialog = await screen.findByRole("dialog");
        const good = within(dialog).getByRole("region", { name: "Going well" });
        const tryThis = within(dialog).getByRole("region", { name: "Try this" });
        const look = within(dialog).getByRole("region", { name: "Needs a look" });

        const down = within(look).getByRole("listitem");
        expect(within(down).getByRole("heading", { name: "Instagram's average daily reach is down 25% against the span before." })).toBeInTheDocument();
        expect(down).toHaveTextContent("This span1,500 a day");
        expect(down).toHaveTextContent("The span before2,000 a day");
        // why it matters waits behind "Why?"
        expect(down).toHaveTextContent("Fewer people are seeing the company's posts than before.");
        // it stands on the account's days, so it claims no posts behind it
        expect(down).not.toHaveTextContent("Early signal");
        expect(within(down).getByRole("link", { name: /See the posts behind it/ })).toHaveAttribute("href", "/social/analytics/content");

        const leads = within(good).getByRole("listitem");
        expect(leads).toHaveTextContent("Formats");
        expect(within(leads).getByTitle(/6 posts behind it/)).toHaveTextContent("Early signal");
        expect(within(leads).getByRole("link", { name: /Plan on the Calendar/ })).toHaveAttribute("href", "/social/calendar");
        // boosting is for those who run the ads: anyone else is shown the post
        expect(within(tryThis).getByRole("link", { name: /Open the post/ })).toHaveAttribute("href", "/social/posts/9");
    });

    it("offers the boost to someone who runs the ads", async () => {
        renderApp("/social/analytics", boss, ...liveAnalytics().handlers);
        await userEvent.click(await screen.findByRole("button", { name: "Show all 3 findings" }));
        const list = within(await screen.findByRole("dialog")).getByRole("region", { name: "Try this" });
        expect(within(list).getByRole("link", { name: /Boost it/ })).toHaveAttribute("href", "/social/posts/9");
    });

    it("says when nothing stands out, and leaves the figures standing when the findings can't be read", async () => {
        const { unmount } = renderApp("/social/analytics", maya, ...liveAnalytics({ findings: findingsOf({ findings: [] }) }).handlers);
        expect(await screen.findByText(/Nothing stands out yet\./)).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /Show all/ })).toBeNull();
        unmount();
        const live = liveAnalytics();
        live.box.findingsFail = true;
        renderApp("/social/analytics", maya, ...live.handlers);
        expect(await screen.findByRole("group", { name: "Instagram idindetails" })).toBeInTheDocument();
        expect(screen.queryByRole("list", { name: "Findings" })).toBeNull();
        expect(screen.queryByText(/Nothing stands out yet/)).toBeNull();
    });
});

describe("the Analytics workspace's Campaigns", () => {
    it("lists each campaign as the API compared it, and says when a campaign has too few posts to judge", async () => {
        const live = liveAnalytics();
        renderApp("/social/analytics/campaigns", maya, ...live.handlers);
        const table = await screen.findByRole("table", { name: "Campaigns" });
        expect(live.box.asked.map((a) => a.tab)).toEqual(["campaigns"]);
        const cells = (name: string) => within(within(table).getByRole("row", { name: new RegExp(`^${name}`) })).getAllByRole("cell").map((c) => c.textContent);
        expect(cells("Villa in Batroun")).toEqual(["Villa in Batroun", "6", "1", "1,500", "420", "7.50%", "×1.4 the usual · 5 posts · Early signal"]);
        // one post, nothing read: dashes and no verdict, never zeros
        expect(cells("Open day")).toEqual(["Open day", "1", "0", "–", "–", "–", "Too few posts to say"]);
        expect(cells("Not in a campaign")[6]).toBe("Too few posts to say");
    });

    it("opens a campaign with its posts by day and its best post, the first one to begin with", async () => {
        renderApp("/social/analytics/campaigns", maya, ...liveAnalytics().handlers);
        const opened = await screen.findByRole("group", { name: "Villa in Batroun" });
        expect(opened).toHaveTextContent("6 posts · Nov 20 to Dec 1");
        expect(within(opened).getByRole("link", { name: "Open the campaign" })).toHaveAttribute("href", "/social/campaigns/7");
        expect(opened).toHaveTextContent("Best post");

        await userEvent.click(screen.getByRole("button", { name: "Open day" }));
        const openDay = screen.getByRole("group", { name: "Open day" });
        expect(openDay).toHaveTextContent("1 post · Dec 9");
        expect(openDay).toHaveTextContent("No post of this campaign can be compared yet.");
        expect(screen.queryByRole("group", { name: "Villa in Batroun" })).toBeNull();

        // the posts in no campaign have no campaign to open
        await userEvent.click(screen.getByRole("button", { name: "Not in a campaign" }));
        expect(within(screen.getByRole("group", { name: "Not in a campaign" })).queryByRole("link", { name: "Open the campaign" })).toBeNull();
    });

    it("says when nothing went out", async () => {
        renderApp("/social/analytics/campaigns", maya, ...liveAnalytics({ campaigns: campaignsOf({ campaigns: [] }) }).handlers);
        expect(await screen.findByText("Nothing went out in this period.")).toBeInTheDocument();
    });
});

describe("what the campaigns led to", () => {
    const cells = (table: HTMLElement, name: string) => within(within(table).getByRole("row", { name: new RegExp(`^${name}`) })).getAllByRole("cell").map((c) => c.textContent);

    it("sets each tagged link's steps side by side for the span asked, with no money for someone who may not see it", async () => {
        const live = liveAnalytics();
        renderApp("/social/analytics/campaigns", maya, ...live.handlers);
        const table = await screen.findByRole("table", { name: "What the campaigns led to" });
        expect(live.box.outcomesAsked).toHaveLength(1);
        expect(live.box.outcomesAsked[0]).toMatchObject({ from: live.box.asked[0].from, to: live.box.asked[0].to, platform: null });

        expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Link", "Posts out", "Reach of its posts", "Website visits", "Form sends seen", "Enquiries", "Clients"]);
        expect(cells(table, "Villa in Batroun")).toEqual(["Villa in Batroun", "6", "9,200", "140", "5", "4", "1"]);
        expect(within(table).getByRole("link", { name: "Villa in Batroun" })).toHaveAttribute("href", "/social/campaigns/7");
        // the bio link has no posts of its own: a dash for their reach, never a zero
        expect(cells(table, "The bio link")).toEqual(["The bio link", "0", "–", "60", "1", "1", "0"]);
        expect(cells(table, "Total")).toEqual(["6", "9,200", "200", "6", "5", "1"]);
        // no step is shown as a share of another
        expect(table).not.toHaveTextContent("%");

        expect(screen.getByText(/They are a floor: only visitors who accepted analytics are counted\./)).toBeInTheDocument();
        expect(screen.getByText(/2 more enquiries arrived by a link with no tag \(1 became a client\)\./)).toHaveTextContent("they may still have come from social media");
    });

    it("shows those clients' agreed revenue only when the API gives it", async () => {
        const base = outcomesOf();
        const outcomes = outcomesOf({ seesRevenue: true, lines: [{ ...base.lines[0], agreedRevenue: 48000 }, { ...base.lines[1], agreedRevenue: 0 }], total: { ...base.total, agreedRevenue: 48000 } });
        renderApp("/social/analytics/campaigns", boss, ...liveAnalytics({ outcomes }).handlers);
        const table = await screen.findByRole("table", { name: "What the campaigns led to" });
        expect(within(table).getByRole("columnheader", { name: "Their agreed revenue" })).toBeInTheDocument();
        expect(cells(table, "Villa in Batroun").at(-1)).toMatch(/48,000/);
        expect(screen.getByText("The revenue is the agreed amount of all of those clients' projects, whenever agreed.")).toBeInTheDocument();
    });

    it("shows unread visits as a dash and says why, and what to do when no link was used", async () => {
        const base = outcomesOf();
        const unread = outcomesOf({ visitsReadAt: null, lines: [{ ...base.lines[0], sessions: null, visitors: null, contactSends: null }], untracedEnquiries: 0, untracedClients: 0 });
        const { unmount } = renderApp("/social/analytics/campaigns", maya, ...liveAnalytics({ outcomes: unread }).handlers);
        const table = await screen.findByRole("table", { name: "What the campaigns led to" });
        expect(cells(table, "Villa in Batroun")).toEqual(["Villa in Batroun", "6", "9,200", "–", "–", "4", "1"]);
        expect(screen.getByText(/haven't been read from Google Analytics yet, so they show as a dash, not as zero\./)).toBeInTheDocument();
        expect(screen.queryByText(/arrived by a link with no tag/)).toBeNull();
        unmount();

        renderApp("/social/analytics/campaigns", maya, ...liveAnalytics({ outcomes: outcomesOf({ lines: [] }) }).handlers);
        expect(await screen.findByText(/No tagged link had a post, a visit or an enquiry in this period\./)).toBeInTheDocument();
    });
});

describe("the Analytics workspace's Paid media", () => {
    it("is shown only to those who run the ads; its address opens the Overview for anyone else", async () => {
        const live = liveAnalytics();
        renderApp("/social/analytics/paid", maya, ...live.handlers);
        expect(await screen.findByRole("tab", { name: "Campaigns" })).toBeInTheDocument();
        expect(screen.queryByRole("tab", { name: "Paid media" })).toBeNull();
        await screen.findByRole("group", { name: "Instagram idindetails" });
        expect(live.box.asked.map((a) => a.tab)).toEqual(["overview"]);
    });

    it("shows the spend beside the days before, the month against its cap, and each goal with the cost of its own result", async () => {
        const live = liveAnalytics();
        renderApp("/social/analytics/paid", boss, ...live.handlers);
        const messages = await screen.findByRole("group", { name: "Goal Messages" });
        expect(live.box.asked.map((a) => a.tab)).toEqual(["paid"]);
        expect(screen.getByRole("tab", { name: "Paid media" })).toHaveAttribute("aria-selected", "true");
        expect(messages).toHaveTextContent("Chats started");
        expect(messages).toHaveTextContent("Cost per chat");
        expect(messages).toHaveTextContent("$2.50");
        // a cost that halved is good news
        expect(within(messages).getByText("−50%").closest(".kpi-delta")).toHaveClass("up");
        // no lead yet: no cost, never $0.00
        const leads = screen.getByRole("group", { name: "Goal Leads" });
        expect(leads).toHaveTextContent("Cost per lead");
        expect(leads).not.toHaveTextContent("$0.00");
        expect(leads).toHaveTextContent("Nothing to compare with yet");
        expect(screen.getByText("of a $300.00 cap")).toBeInTheDocument();
        expect(screen.getByText("$45.50")).toBeInTheDocument();
        expect(screen.getByRole("link", { name: "Open Ads" })).toHaveAttribute("href", "/social/ads");
    });

    it("orders the campaigns as asked, one with no result last, and names where the money went", async () => {
        renderApp("/social/analytics/paid", boss, ...liveAnalytics().handlers);
        const table = await screen.findByRole("table", { name: "Ad campaigns" });
        const names = () => within(table).getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell")[0].textContent);
        expect(names()).toEqual(["Spring leads", "Boost: a villa above the sea"]);
        await userEvent.click(screen.getByRole("tab", { name: "Lowest cost" }));
        expect(names()).toEqual(["Boost: a villa above the sea", "Spring leads"]);
        expect(within(table).getByRole("row", { name: /^Spring leads/ })).toHaveTextContent("– leads");

        const byPlatform = screen.getByRole("group", { name: "Spend by platform" });
        expect(byPlatform).toHaveTextContent("Instagram · 75% · 36,000 impressions · 12 results");
        expect(byPlatform).toHaveTextContent("Facebook · 25% · 12,000 impressions");
        await userEvent.click(screen.getByRole("tab", { name: "Age and gender" }));
        expect(screen.getByRole("group", { name: "Spend by age and gender" })).toHaveTextContent("25-34 · Women · 58%");
        await userEvent.click(screen.getByRole("tab", { name: "Country" }));
        expect(screen.getByRole("group", { name: "Spend by country" })).toHaveTextContent("Lebanon · 100%");
    });

    it("sets a boosted post's own reach before and now beside its ad, a dash where it wasn't read before", async () => {
        renderApp("/social/analytics/paid", boss, ...liveAnalytics().handlers);
        const table = await screen.findByRole("table", { name: "Boosted posts" });
        const cells = within(within(table).getAllByRole("row")[1]).getAllByRole("cell");
        expect(cells.map((c) => c.textContent)).toEqual(["Boost: a villa above the sea", "Facebook", "Nov 20", "–", "9,400", "–", "210", "$40.00", "16 chats started", "$2.50", "Open the post"]);
        expect(cells[3]).toHaveAttribute("title", "The post wasn't read before its boost began");
        expect(within(cells[10]).getByRole("link")).toHaveAttribute("href", "/social/posts/3");
    });

    it("says when the ad account was never read, and when no ad ran", async () => {
        const { unmount } = renderApp("/social/analytics/paid", boss, ...liveAnalytics({ paid: paidOf({ connected: false, lastReadAt: null }) }).handlers);
        expect(await screen.findByText("The ad account isn't connected yet")).toBeInTheDocument();
        unmount();
        renderApp("/social/analytics/paid", boss, ...liveAnalytics({ paid: paidOf({ campaigns: [], goals: [], splits: [], boosted: [], spend: { value: null, previous: null, change: null, changePercent: null } }) }).handlers);
        expect(await screen.findByText("No ad ran in this period.")).toBeInTheDocument();
    });
});

describe("a post's own figures", () => {
    const out = (change = {}) => postOf(7, {
        status: "published", canEdit: false, canPublish: false, canDelete: false, canSubmit: false, canSchedule: false,
        targets: [targetOf(70, "instagram", "feed", { status: "published" }), targetOf(71, "facebook", "feed", { status: "published" })], ...change,
    });

    it("shows each place's latest figures, a dash for one the platform didn't give, Not read yet, and a chart of interactions by day", async () => {
        const analytics = liveAnalytics();
        renderApp("/social/posts/7", maya, servedOptions(), ...analytics.handlers, ...livePost(out()).handlers);
        const section = (await screen.findByText("Figures")).closest(".panel") as HTMLElement;
        const instagram = await within(section).findByRole("group", { name: "Figures of the Instagram post" });
        expect(instagram).toHaveTextContent("Reach1,200");
        expect(instagram).toHaveTextContent("Interactions100");
        expect(instagram).toHaveTextContent("Saves–");
        expect(within(instagram).getByRole("img", { name: "Interactions of the Instagram post by day" })).toBeInTheDocument();
        // what its kind adds, only where the platform gave it, and how it stands against its usual
        expect(instagram).toHaveTextContent("Interaction rate8.33%");
        expect(instagram).toHaveTextContent("Reposts3");
        expect(instagram).toHaveTextContent("Profile visits21");
        expect(instagram).toHaveTextContent("Average watch time6.4 s");
        expect(instagram).not.toHaveTextContent("Follows");
        expect(instagram).toHaveTextContent("×1.8Above its usual");
        const curve = within(instagram).getByRole("table", { name: "Reach of the Instagram post by age, beside the usual" });
        expect(within(curve).getAllByRole("row").slice(1).map((r) => r.textContent)).toEqual(
            ["Day 1400300 (9 posts)", "Day 3900520 (9 posts)", "Day 71,200667 (8 posts)", "Day 28––"]);
        expect(within(within(section).getByRole("group", { name: "Figures of the Facebook post" })).getByText("Not read yet")).toBeInTheDocument();
        expect(section).toHaveTextContent("Read 1 hour ago");
        expect(analytics.box.postAsked).toBe(1);
    });

    it("is asked for a post that is partly out too", async () => {
        const analytics = liveAnalytics();
        renderApp("/social/posts/7", boss, servedOptions(), ...analytics.handlers, ...livePost(out({ status: "partly_published" })).handlers);
        expect(await screen.findByText("Figures")).toBeInTheDocument();
    });

    it("has no figures for a post that hasn't gone out, and asks for none", async () => {
        const analytics = liveAnalytics();
        renderApp("/social/posts/7", maya, servedOptions(), ...analytics.handlers, ...livePost(out({ status: "scheduled", scheduledAt: "2099-01-01T08:00:00Z" })).handlers);
        await screen.findByText("Where it went");
        expect(screen.queryByText("Figures")).toBeNull();
        expect(analytics.box.postAsked).toBe(0);
    });

    it("shows nothing, and asks for nothing, to someone without the permission", async () => {
        const analytics = liveAnalytics();
        const noFigures = withPermissions(maya, { revoke: [P.SOCIAL_ANALYTICS_VIEW] });
        renderApp("/social/posts/7", noFigures, servedOptions(), ...analytics.handlers, ...livePost(out()).handlers);
        await screen.findByText("Where it went");
        expect(screen.queryByText("Figures")).toBeNull();
        expect(analytics.box.postAsked).toBe(0);
    });
});

describe("the Content tab's table", () => {
    const openTable = async () => {
        renderApp("/social/analytics/content", maya, ...liveAnalytics().handlers);
        const panel = (await screen.findByRole("list", { name: "Posts" })).closest(".panel") as HTMLElement;
        await userEvent.click(within(panel).getByRole("tab", { name: "Table" }));
        return panel;
    };

    it("lists every post with every column, a dash for a figure the platform didn't give, and Not read yet for a place with no reading", async () => {
        const all = await openTable();
        const rows = within(all).getAllByRole("row").slice(1);
        expect(rows).toHaveLength(4);

        const [first, second, third] = rows;
        expect(within(first).getAllByRole("cell").map((c) => c.textContent)).toEqual(
            ["Dec 1", "Instagram post", "Picture", "Post number 1", "1,200", "3,400", "80", "6", "4", "10", "100", "8.33%", "×1.8Above its usual", ""]);
        expect(within(first).getByRole("link", { name: "Post number 1" })).toHaveAttribute("href", "/social/posts/1");
        const outside = within(first).getByRole("link", { name: /Open the Instagram post on Instagram/ });
        expect(outside).toHaveAttribute("href", "https://www.instagram.com/p/post1/");
        expect(outside).toHaveAttribute("target", "_blank");
        expect(outside).toHaveAttribute("rel", "noopener noreferrer");

        expect(within(second).getByText("Not read yet")).toBeInTheDocument();
        expect(within(second).queryByText("0")).toBeNull();

        // Facebook gave no reach, views or saves: dashes, and with no link to the platform there is no icon
        expect(within(third).getAllByRole("cell").map((c) => c.textContent)).toEqual(
            ["Dec 1", "Facebook story", "Story", "Post number 3", "–", "–", "80", "6", "4", "–", "100", "–", "No comparison yet", ""]);
        expect(within(third).queryByRole("link", { name: /Open the/ })).toBeNull();
        // the table scrolls sideways on a phone, as the app's other wide tables do
        expect(all.querySelector(".tbl-wrap > table.tbl-min")).not.toBeNull();
    });

    it("filters by the words in the text and by platform, and says when none match", async () => {
        const all = await openTable();
        const rowsOf = () => within(all).getAllByRole("row").slice(1);
        const platforms = within(all).getByRole("group", { name: "Platform" });

        await userEvent.click(within(platforms).getByRole("button", { name: "Facebook" }));
        expect(rowsOf()).toHaveLength(1);
        expect(rowsOf()[0]).toHaveTextContent("Post number 3");
        await userEvent.click(within(platforms).getByRole("button", { name: "All" }));
        await userEvent.type(within(all).getByRole("textbox", { name: "Search the text of the posts" }), "number 1");
        expect(rowsOf()).toHaveLength(1);
        expect(rowsOf()[0]).toHaveTextContent("Post number 1");
        await userEvent.click(within(platforms).getByRole("button", { name: "Facebook" }));
        expect(within(all).getByText("No post matches.")).toBeInTheDocument();
    });
});
