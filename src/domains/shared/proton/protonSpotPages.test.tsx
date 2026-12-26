import { waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { RequestHandler } from "msw";
import { describe, expect, it } from "vitest";
import table from "@/api/protonSpots.json";
import type { CurrentUser } from "@/api/types";
import { permissionsOf, type Domain } from "@/app/permissions/permissions";
import { projectHandlers } from "@/test/fixtures";
import { accountHandlers } from "@/test/fixtures/account";
import { activityHandlers } from "@/test/fixtures/activity";
import { billingHandlers } from "@/test/fixtures/billing";
import { boqHandlers } from "@/test/fixtures/boqs";
import { budgetHandlers } from "@/test/fixtures/budget";
import { companyHandlers } from "@/test/fixtures/company";
import { companyPayHandlers } from "@/test/fixtures/companyPay";
import { domainInsightHandlers } from "@/test/fixtures/domainInsights";
import { executionMoneyHandlers } from "@/test/fixtures/executionMoney";
import { financialsHandlers } from "@/test/fixtures/financials";
import { insightHandlers } from "@/test/fixtures/insights";
import { overviewHandlers } from "@/test/fixtures/overview";
import { projectWorkHandlers } from "@/test/fixtures/project";
import { peopleHandlers } from "@/test/fixtures/people";
import { reportHandlers } from "@/test/fixtures/reports";
import { salaryHandlers } from "@/test/fixtures/salaries";
import { siteHandlers } from "@/test/fixtures/site";
import { workHandlers } from "@/test/fixtures/work";
import { personas } from "@/test/personas";
import { renderApp } from "@/test/renderApp";
import { stepOf } from "./uiCommands";

/**
 * Every part Proton scrolls to is where the API opens it (22 Dec 2026). The API's spots table (ProtonSpots.cs, written to
 * src/api/protonSpots.json by `npm run api:types`) gives the command that opens each spot's page; this opens it as
 * Proton would, through the app's own routes, and looks for the spot's marker there. A part moved to another page,
 * tab or part fails here until its row in ProtonSpots.cs moves with it. A strip of figures must show each figure the
 * API lists for it. protonSpots.test.ts checks that every spot is marked somewhere at all.
 */

type Command = { type: string; domain?: string; id?: number; spot: string; [key: string]: unknown };
const SPOTS = table as Record<string, { open: Command; rows?: string; figures?: string[] }>;

/**
 * The spots these tests can't draw: their page shows them only with data no fixture serves yet (a service area's
 * pages, an empty list that shows nothing), so only protonSpots.test.ts checks them. Give a page fixtures and take its
 * spots off this list.
 */
const NO_FIXTURES = "its area's tests serve their own data: no shared fixtures yet";
const UNDRAWN: Record<string, string> = {
    ...undrawn(NO_FIXTURES, "higgsfield_making", "higgsfield_by_person", "higgsfield_plan_runs", "higgsfield_months", "higgsfield_caps"),
    ...undrawn(NO_FIXTURES, "proton_budget_by_person", "proton_budget_by_day", "proton_budget_by_tool", "proton_budget_conversations",
        "proton_budget_changes", "proton_budget_top_up"),
    ...undrawn(NO_FIXTURES, "workload_people", "pocket_contributions", "pocket_requests"),
    ...undrawn("each group shows only when it has work, and no fixture hands any out", "handed_out_late", "handed_out_due_soon", "handed_out_open", "handed_out_done"),
    ...undrawn(NO_FIXTURES, "lead_deeper_look", "lead_details", "lead_note", "setup_objectives", "job_applicants", "job_careers_page"),
    ...undrawn(NO_FIXTURES, "posts_list", "campaigns_list", "campaign_brief", "campaign_posts", "post_preview", "post_checks", "post_outcome",
        "post_figures", "post_boosts", "ads_worth_boosting", "ads_campaigns", "ads_caps", "social_platform_data"),
    ...undrawn(NO_FIXTURES, "social_findings", "social_best_and_weakest", "social_post_results", "social_discovery", "social_consistency",
        "social_campaign_posts", "social_outcomes", "social_ad_goals", "social_ad_campaigns", "social_ad_splits", "social_boosted_posts",
        "social_figures", "social_publishing_figures", "social_ad_figures", "ads_figures", "searches_figures"),
    ...undrawn(NO_FIXTURES, "website_strip", "website_social_links", "website_favicon", "website_picture_check"),
    ...undrawn("they show only with a Google Analytics report, which no fixture serves", "website_sources", "website_top_pages", "website_regions",
        "website_audience", "website_key_actions"),
};

function undrawn(why: string, ...spots: string[]) {
    return Object.fromEntries(spots.map((spot) => [spot, why]));
}

/**
 * The places that need their own setup, by any spot on them: who sees the place (an employee's own pages, a site staff
 * member's log, a project's work for someone who logs their own), the record its fixtures serve (Proton opens record 1),
 * and the fixtures that answer first where the shared ones would answer for another record.
 */
const SETUP: Record<string, { user?: CurrentUser; id?: number; first?: RequestHandler[] }> = {
    daily_log_logs: { user: personas.executionEmployee },
    profile_hours_balance: { user: personas.designEmployee },
    my_work_activity: { user: personas.designEmployee },
    log_hours_short_days: { user: personas.designEmployee },
    project_recent_work: { user: personas.designEmployee },
    person_overtime: { id: 9, first: peopleHandlers },
    person_site_activity: { id: 9 },
    project_insight_departments: { id: 2, first: [...insightHandlers, ...projectWorkHandlers] },
};

const DESIGN_FIXTURES: RequestHandler[] = [
    ...projectHandlers, ...overviewHandlers, ...financialsHandlers, ...billingHandlers, ...domainInsightHandlers, ...insightHandlers,
    ...budgetHandlers, ...peopleHandlers, ...reportHandlers, ...activityHandlers, ...workHandlers, ...companyHandlers,
    ...companyPayHandlers, ...salaryHandlers,
];
const EXECUTION_FIXTURES: RequestHandler[] = [...siteHandlers, ...executionMoneyHandlers, ...accountHandlers, ...boqHandlers];

/** A spot as ProtonSpots.cs names it: project_cost_charts is ProtonSpot.ProjectCostCharts. */
const member = (spot: string) => `ProtonSpot.${spot.replace(/(^|_)([a-z0-9])/g, (_, __, c: string) => c.toUpperCase())}`;

/** Where a spot is: its page and tab, or its record's page, tab and part. */
const placeOf = (open: Command) => JSON.stringify({ ...open, spot: undefined, label: undefined });

const places = Object.entries(SPOTS).reduce<Map<string, { open: Command; spots: string[] }>>((all, [spot, { open }]) => {
    const key = placeOf(open);
    const place = all.get(key) ?? { open, spots: [] };
    place.spots.push(spot);
    return all.set(key, place);
}, new Map());

const drawn = [...places.values()]
    .map(({ open, spots }) => ({ open, spots: spots.filter((spot) => !(spot in UNDRAWN)) }))
    .filter((place) => place.spots.length > 0);

describe("Proton's spots are on the pages the API opens them on", () => {
    it.each(drawn.map((place) => [place.spots.join(", "), place] as const))("%s", async (_, { open, spots }) => {
        const setup = spots.map((spot) => SETUP[spot]).find(Boolean) ?? {};
        const user = setup.user ?? personas.superAdmin;
        const command = { ...open, id: open.id == null ? undefined : setup.id ?? open.id };
        const step = stepOf(command, permissionsOf(user), (open.domain ?? user.domain ?? "design") as Domain);
        expect(step?.kind, `The app has no page for ${JSON.stringify(open)}`).toBe("go");
        const path = step?.kind === "go" ? step.path : "";

        renderApp(path, user, ...setup.first ?? [], ...(open.domain === "execution" ? [...EXECUTION_FIXTURES, ...DESIGN_FIXTURES] : DESIGN_FIXTURES));

        await allShown(spots.filter((spot) => !BEHIND_A_TAB.includes(spot)), path);
        // a strip kept behind a tab of its own is shown as Proton shows it: by pressing that tab
        for (const spot of spots.filter((s) => BEHIND_A_TAB.includes(s))) {
            await userEvent.click(await waitFor(() => {
                const tab = document.querySelector(`[data-proton-shows="${spot}"]`);
                expect(tab, `No tab on ${path} shows ${spot}`).not.toBeNull();
                return tab!;
            }));
            await allShown([spot], path);
        }
    }, 20_000);
});

/** The strips that share their place with another, one shown at a time (KpiTabs). */
const BEHIND_A_TAB = ["dashboard_activity", "client_activity"];

/** Waits for the page to show these spots, each strip with every figure the API lists for it. */
const allShown = (spots: string[], path: string) => waitFor(() => {
    const missing = spots.filter((spot) => !document.querySelector(`[data-proton-spot="${spot}"]`));
    expect(missing, `Not on ${path}, where ProtonSpots.cs opens them: ${missing.map(member).join(", ")}. If a part moved, move its `
        + "row in ID-Indetails.api/Proton/Ui/ProtonSpots.cs with it and run npm run api:types.").toEqual([]);
    const unmarked = spots.flatMap((spot) => (SPOTS[spot].figures ?? [])
        .filter((figure) => !document.querySelector(`[data-proton-spot="${spot}"] [data-proton-figure="${figure}"]`)).map((figure) => `${spot}: ${figure}`));
    expect(unmarked, "Figures the API lists on a strip that doesn't show them").toEqual([]);
}, { timeout: 8_000 });
