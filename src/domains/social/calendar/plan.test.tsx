import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { P } from "@/app/permissions/codes";
import { fmtDateY } from "@/shared/format/time";
import { personas, withPermissions } from "@/test/personas";
import { renderApp } from "@/test/renderApp";
import { campaignsOf, campaignsPath, summaryOfCampaign } from "../campaigns/campaignsTestKit";
import { liveCalendar, planPath } from "./calendarTestKit";
import type { PlanEstimate, PlanRun, PlanRunBody, PlanRunCampaign } from "./planApi";

const boss = personas.superAdmin;
const maya = personas.socialAdmin;
const publisher = withPermissions(personas.socialAdmin, { grant: [P.SOCIAL_PUBLISH] });

// Thursday 10 December 2026 in Beirut: tomorrow is the 11th
beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T08:00:00Z"));
    localStorage.clear();
});
afterEach(() => vi.useRealTimers());

const campaignOfRun = (campaignId: number, name: string, change: Partial<PlanRunCampaign> = {}): PlanRunCampaign => ({
    campaignId, name, status: "queued", postsScheduled: 0, error: null, summary: null, ...change,
});

const runOf = (change: Partial<PlanRun> = {}): PlanRun => ({
    id: 4, status: "running", from: "2026-12-11", to: "2027-01-09", startedBy: { id: 1, name: "Rana" },
    createdAt: "2026-12-10T07:00:00Z", startedAt: "2026-12-10T07:00:05Z", finishedAt: null, postsScheduled: 0, usd: null,
    mediaLimitUsd: 0, mediaSpentUsd: 0,
    campaigns: [
        campaignOfRun(1, "Villa Beirut opening", { status: "done", postsScheduled: 4, summary: "Four posts on the pool and the lobby." }),
        campaignOfRun(2, "Office fit-out", { status: "running" }),
        campaignOfRun(3, "Winter offers"),
    ],
    ...change,
});

const estimateOf = (change: Partial<PlanEstimate> = {}): PlanEstimate => ({
    campaigns: 1, questions: 3, questionsLeft: 47, usd: null, basedOnRuns: 12, mediaLeftUsd: null, ...change,
});

/** The plan runs as the API would answer them: the current run, the estimate, and what Start and Stop were sent. */
function livePlan(
    current: PlanRun | null = null,
    estimate: (ids: number[], withMedia: boolean) => PlanEstimate = (ids) => estimateOf({ campaigns: ids.length }),
) {
    const box = { current, started: [] as PlanRunBody[], stopped: [] as number[], estimates: [] as number[][], withMedia: [] as boolean[] };
    const handlers = [
        http.get(`${planPath}/current`, () => (box.current ? HttpResponse.json(box.current) : new HttpResponse(null, { status: 204 }))),
        http.get(`${planPath}/estimate`, ({ request }) => {
            const search = new URL(request.url).searchParams;
            const ids = search.getAll("campaignIds").map(Number);
            box.estimates.push(ids);
            box.withMedia.push(search.get("withMedia") === "true");
            return HttpResponse.json(estimate(ids, search.get("withMedia") === "true"));
        }),
        http.post(planPath, async ({ request }) => {
            const body = (await request.json()) as PlanRunBody;
            box.started.push(body);
            box.current = runOf({ status: "queued", from: body.from, to: body.to, campaigns: body.campaignIds.map((id) => campaignOfRun(id, `Campaign ${id}`)) });
            return HttpResponse.json(box.current, { status: 201 });
        }),
        http.post(`${planPath}/:id/stop`, ({ params }) => {
            box.stopped.push(Number(params.id));
            box.current = runOf({ status: "stopped", postsScheduled: 4, finishedAt: "2026-12-10T07:05:00Z" });
            return HttpResponse.json(box.current);
        }),
        http.get(campaignsPath, () => HttpResponse.json(campaignsOf([
            summaryOfCampaign(1, "Villa Beirut opening"),
            summaryOfCampaign(2, "Office fit-out", { websiteProject: null, project: { id: 8, title: "Hamra offices", pictureFileId: null } }),
            ...Array.from({ length: 10 }, (_, i) => summaryOfCampaign(10 + i, `Campaign ${10 + i}`, { websiteProject: null })),
        ]))),
    ];
    return { box, handlers };
}

async function openWindow() {
    await userEvent.click(await screen.findByRole("button", { name: "Plan with Proton" }));
    return screen.findByRole("dialog", { name: "Plan with Proton" });
}

/** Picks a campaign from the window's search list; the list closes on its own only when the window does. */
async function pick(dialog: HTMLElement, name: string) {
    const opener = await within(dialog).findByRole("button", { name: "Campaigns" });
    await userEvent.click(opener);
    await userEvent.type(screen.getByRole("textbox", { name: "Search campaigns" }), name);
    await userEvent.click(screen.getByRole("option", { name: new RegExp(`^${name}`) }));
    await userEvent.keyboard("{Escape}");
}

describe("Plan with Proton", () => {
    it("is offered only to someone who both publishes and uses Proton", async () => {
        const { unmount } = renderApp("/social/calendar", boss, ...livePlan().handlers, ...liveCalendar().handlers);
        expect(await screen.findByRole("button", { name: "Plan with Proton" })).toBeInTheDocument();
        unmount();

        const second = renderApp("/social/calendar", publisher, ...livePlan().handlers, ...liveCalendar().handlers);
        expect(await screen.findByRole("button", { name: "Plan with Proton" })).toBeInTheDocument();
        second.unmount();

        const third = renderApp("/social/calendar", maya, ...liveCalendar().handlers);
        expect(await screen.findByRole("link", { name: "New post" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Plan with Proton" })).not.toBeInTheDocument();
        third.unmount();

        renderApp("/social/calendar", withPermissions(boss, { revoke: [P.PROTON_USE] }), ...liveCalendar().handlers);
        expect(await screen.findByRole("heading", { name: "Calendar" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Plan with Proton" })).not.toBeInTheDocument();
    });

    it("starts with tomorrow and the 29 days after it, and refuses a period longer than 31 days", async () => {
        renderApp("/social/calendar", boss, ...livePlan().handlers, ...liveCalendar().handlers);
        const dialog = await openWindow();
        expect(within(dialog).getByText(/Nothing goes out until someone approves it/)).toBeInTheDocument();
        expect(within(dialog).getByLabelText("From")).toHaveValue(fmtDateY("2026-12-11"));
        expect(within(dialog).getByLabelText("To")).toHaveValue(fmtDateY("2027-01-09"));
        // each campaign with its project, found by either
        await userEvent.click(within(dialog).getByRole("button", { name: "Campaigns" }));
        await userEvent.type(screen.getByRole("textbox", { name: "Search campaigns" }), "hamra");
        expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Office fit-out · Hamra offices"]);
        await userEvent.keyboard("{Escape}");
        const start = within(dialog).getByRole("button", { name: "Start planning" });
        expect(start).toBeDisabled();

        await pick(dialog, "Villa Beirut opening");
        await waitFor(() => expect(start).toBeEnabled());

        const to = within(dialog).getByLabelText("To");
        await userEvent.clear(to);
        await userEvent.type(to, "2027-01-11");
        await userEvent.tab();
        expect(await within(dialog).findByText("Plan at most 31 days at a time.")).toBeInTheDocument();
        expect(start).toBeDisabled();
    });

    it("adds a picked campaign as a bubble, removes it when clicked, and stops at 10", async () => {
        renderApp("/social/calendar", boss, ...livePlan().handlers, ...liveCalendar().handlers);
        const dialog = await openWindow();
        await pick(dialog, "Villa Beirut opening");
        const bubble = within(dialog).getByRole("button", { name: "Remove Villa Beirut opening" });
        await userEvent.click(within(dialog).getByRole("button", { name: "Campaigns" }));
        expect(screen.queryByRole("option", { name: /Villa Beirut opening/ })).not.toBeInTheDocument();
        await userEvent.keyboard("{Escape}");
        await userEvent.click(bubble);
        expect(within(dialog).queryByRole("button", { name: "Remove Villa Beirut opening" })).not.toBeInTheDocument();

        for (let i = 10; i < 20; i++) await pick(dialog, `Campaign ${i}`);
        expect(within(dialog).getByRole("button", { name: "Campaigns" })).toBeDisabled();
        expect(within(dialog).getByText("10 campaigns chosen")).toBeInTheDocument();
    });

    it("tells a super admin the cost in dollars, from past runs or as a first estimate", async () => {
        let past = 12;
        renderApp("/social/calendar", boss, ...livePlan(null, (ids) => estimateOf({ campaigns: ids.length, usd: ids.length === 1 ? 0.12 : 0.35, basedOnRuns: past })).handlers, ...liveCalendar().handlers);
        const dialog = await openWindow();
        await pick(dialog, "Villa Beirut opening");
        expect(await within(dialog).findByText("Usually about $0.12 for 1 campaign (the median of the last 12 runs).")).toBeInTheDocument();
        past = 0;
        await pick(dialog, "Office fit-out");
        expect(await within(dialog).findByText("About $0.35 for 2 campaigns (a first estimate; there are no past runs yet).")).toBeInTheDocument();
    });

    it("tells anyone else the Proton questions it uses, and holds Start when there aren't enough left", async () => {
        const plan = livePlan(null, (ids) => estimateOf({ campaigns: ids.length, questions: ids.length * 3, questionsLeft: 4 }));
        renderApp("/social/calendar", publisher, ...plan.handlers, ...liveCalendar().handlers);
        const dialog = await openWindow();
        await pick(dialog, "Villa Beirut opening");
        expect(await within(dialog).findByText("Uses about 3 of your Proton questions this month (you have 4 left).")).toBeInTheDocument();
        expect(within(dialog).queryByText(/\$/)).not.toBeInTheDocument();
        await pick(dialog, "Office fit-out");
        expect(await within(dialog).findByText("That's more than you have left this month.")).toBeInTheDocument();
        expect(within(dialog).getByRole("button", { name: "Start planning" })).toBeDisabled();
        expect(plan.box.estimates.at(-1)).toEqual([1, 2]);
    });

    it("sends the campaigns and the period, closes, and shows Proton at work", async () => {
        const plan = livePlan();
        renderApp("/social/calendar", boss, ...plan.handlers, ...liveCalendar().handlers);
        const dialog = await openWindow();
        await pick(dialog, "Office fit-out");
        await pick(dialog, "Villa Beirut opening");
        const start = within(dialog).getByRole("button", { name: "Start planning" });
        await waitFor(() => expect(start).toBeEnabled());
        await userEvent.click(start);
        await waitFor(() => expect(screen.queryByRole("dialog", { name: "Plan with Proton" })).not.toBeInTheDocument());
        expect(plan.box.started).toEqual([{ campaignIds: [2, 1], from: "2026-12-11", to: "2027-01-09", mediaLimitUsd: 0 }]);
        expect(await screen.findByText("Proton is planning — campaign 1 of 2: Campaign 2")).toBeInTheDocument();
    });

    it("offers money for media only where Higgsfield is set up, holds it to the month's rest, and sends it", async () => {
        const { unmount } = renderApp("/social/calendar", boss, ...livePlan().handlers, ...liveCalendar().handlers);
        let dialog = await openWindow();
        await pick(dialog, "Villa Beirut opening");
        await within(dialog).findByText(/Proton questions/);
        expect(within(dialog).queryByLabelText("Money for media")).not.toBeInTheDocument();
        unmount();

        const plan = livePlan(null, (ids, withMedia) => estimateOf({ campaigns: ids.length, questions: ids.length * (withMedia ? 2 : 1), mediaLeftUsd: 12.5 }));
        renderApp("/social/calendar", boss, ...plan.handlers, ...liveCalendar().handlers);
        dialog = await openWindow();
        await pick(dialog, "Villa Beirut opening");
        const field = await within(dialog).findByLabelText("Money for media");
        expect(within(dialog).getByText(/up to \$12\.50 is left of this month's cap/)).toBeInTheDocument();

        await userEvent.type(field, "20");
        expect(await within(dialog).findByText("Only $12.50 of this month's Higgsfield cap is left.")).toBeInTheDocument();
        expect(within(dialog).getByRole("button", { name: "Start planning" })).toBeDisabled();

        await userEvent.clear(field);
        await userEvent.type(field, "5");
        // the estimate is asked again with two questions a campaign
        await waitFor(() => expect(plan.box.withMedia.at(-1)).toBe(true));
        const start = within(dialog).getByRole("button", { name: "Start planning" });
        await waitFor(() => expect(start).toBeEnabled());
        await userEvent.click(start);
        await waitFor(() => expect(plan.box.started).toHaveLength(1));
        expect(plan.box.started[0].mediaLimitUsd).toBe(5);
    });

    it("says so when Proton is already planning", async () => {
        const plan = livePlan();
        renderApp("/social/calendar", boss, http.post(planPath, () => HttpResponse.json(
            { type: "conflict", code: "social_plan_busy", message: "A plan is already running.", errors: null }, { status: 409 })),
        ...plan.handlers, ...liveCalendar().handlers);
        const dialog = await openWindow();
        await pick(dialog, "Villa Beirut opening");
        const start = within(dialog).getByRole("button", { name: "Start planning" });
        await waitFor(() => expect(start).toBeEnabled());
        await userEvent.click(start);
        expect(await within(dialog).findByText("Proton is already planning. Wait for it to finish or stop it.")).toBeInTheDocument();
    });
});

describe("Proton's planning on the calendar", () => {
    it("shows which campaign Proton is on, and Stop stops it and asks for the calendar again", async () => {
        const plan = livePlan(runOf());
        const calendar = liveCalendar();
        renderApp("/social/calendar", boss, ...plan.handlers, ...calendar.handlers);
        const strip = await screen.findByRole("status", { name: "Proton's planning" });
        expect(await within(strip).findByText("Proton is planning — campaign 2 of 3: Office fit-out")).toBeInTheDocument();
        expect(within(strip).getByRole("progressbar", { name: "Planning progress" })).toHaveAttribute("aria-valuenow", "1");
        await waitFor(() => expect(calendar.box.asked.length).toBeGreaterThan(0));
        const asked = calendar.box.asked.length;

        await userEvent.click(within(strip).getByRole("button", { name: "Stop" }));
        expect(plan.box.stopped).toEqual([4]);
        expect(await screen.findByText("Planning was stopped. The 4 posts it scheduled wait for approval.")).toBeInTheDocument();
        await waitFor(() => expect(calendar.box.asked.length).toBeGreaterThan(asked));
    });

    it("says what a finished run scheduled, each campaign in the details, and stays hidden once hidden", async () => {
        const done = runOf({
            status: "done", postsScheduled: 9, finishedAt: "2026-12-10T07:10:00Z",
            campaigns: [
                campaignOfRun(1, "Villa Beirut opening", { status: "done", postsScheduled: 9, summary: "Nine posts on the pool and the lobby." }),
                campaignOfRun(2, "Office fit-out", { status: "failed", error: "The project has no pictures." }),
                campaignOfRun(3, "Winter offers", { status: "done" }),
            ],
        });
        const { unmount } = renderApp("/social/calendar", boss, ...livePlan(done).handlers, ...liveCalendar().handlers);
        expect(await screen.findByText("Proton scheduled 9 posts for 3 campaigns. They wait for approval.")).toBeInTheDocument();
        expect(screen.queryByText("Nine posts on the pool and the lobby.")).not.toBeInTheDocument();
        await userEvent.click(screen.getByRole("button", { name: "Details" }));
        const list = screen.getByRole("list", { name: "Each campaign" });
        expect(within(list).getByText("Nine posts on the pool and the lobby.")).toBeInTheDocument();
        expect(within(list).getByText(/The project has no pictures\./)).toBeInTheDocument();
        expect(within(list).getByText(/0 posts/)).toBeInTheDocument();
        expect(screen.queryByText(/spent on media/)).not.toBeInTheDocument();

        await userEvent.click(screen.getByRole("button", { name: "Hide" }));
        expect(screen.queryByText(/Proton scheduled 9 posts/)).not.toBeInTheDocument();
        unmount();

        renderApp("/social/calendar", boss, ...livePlan(done).handlers, ...liveCalendar().handlers);
        expect(await screen.findByRole("heading", { name: "Calendar" })).toBeInTheDocument();
        await screen.findByText("0 posts");
        expect(screen.queryByText(/Proton scheduled 9 posts/)).not.toBeInTheDocument();
    });

    it("says in the details what a run's media took against what it was given", async () => {
        const done = runOf({
            status: "done", postsScheduled: 2, finishedAt: "2026-12-10T07:10:00Z", mediaLimitUsd: 5, mediaSpentUsd: 0.61,
            campaigns: [campaignOfRun(1, "Villa Beirut opening", { status: "done", postsScheduled: 2 })],
        });
        renderApp("/social/calendar", boss, ...livePlan(done).handlers, ...liveCalendar().handlers);
        await userEvent.click(await screen.findByRole("button", { name: "Details" }));
        expect(screen.getByText("$0.61 of $5.00 spent on media made with Higgsfield.")).toBeInTheDocument();
    });
});
