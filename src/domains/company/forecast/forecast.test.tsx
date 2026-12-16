import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { P } from "@/app/permissions/codes";
import { money } from "@/shared/format/money";
import { companyHandlers } from "@/test/fixtures/company";
import { forecast, forecastWithoutSalaries } from "@/test/fixtures/forecast";
import { personas, withPermissions } from "@/test/personas";
import { renderApp } from "@/test/renderApp";

const rana = personas.superAdmin;
const forecastAt = "/api/finance/insights/company/forecast";

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-30T09:00:00Z"));
});
afterEach(() => vi.useRealTimers());

/** A panel, by its title. */
const panel = (title: string) => screen.getByText(title).closest(".panel") as HTMLElement;

/** The table's row for a month, by its label. */
const row = async (label: string) => (await screen.findByText(label)).closest("tr") as HTMLElement;

describe("The company's forecast", () => {
    it("shows this month and the months ahead in the case picked, as the API worked them out", async () => {
        const user = userEvent.setup();
        renderApp("/company/overview?tab=forecast", rana, http.get(forecastAt, () => HttpResponse.json(forecast)), ...companyHandlers);

        const october = await row("October 2026");
        expect(within(october).getByText(money.fmt(5_300))).toBeInTheDocument();
        expect(within(october).getByText(money.fmt(5_476.67))).toBeInTheDocument();
        expect(within(october).getByText(money.fmt(2_000))).toBeInTheDocument();
        expect(await row("September 2026 (this month)")).toBeInTheDocument();
        expect(screen.getByText("December 2026")).toBeInTheDocument();

        await user.click(screen.getByRole("tab", { name: "Worse" }));
        const worse = await row("October 2026");
        expect(within(worse).getByText(money.fmt(4_800))).toBeInTheDocument();
        expect(within(worse).getByText(money.fmt(-1_963.33))).toBeInTheDocument();
        expect(screen.getByText(/every overdue invoice taken as lost/)).toBeInTheDocument();
        expect(screen.getByText(/depends on Lebanon's economy, news and security/)).toBeInTheDocument();

        // what goes out each month, salaries included, and what clients owe
        expect(within(panel("Each month ahead")).getByText("Salaries")).toBeInTheDocument();
        expect(screen.getByText("Of which over 90 days")).toBeInTheDocument();
        expect(screen.getByRole("note", { name: "How the forecast is worked out" })).toHaveTextContent("One-off company expenses");
    });

    it("says the money out is before salaries for someone who can't see them", async () => {
        renderApp("/company/overview?tab=forecast", rana, http.get(forecastAt, () => HttpResponse.json(forecastWithoutSalaries)), ...companyHandlers);

        expect(await screen.findByText(/Money out is before salaries/)).toBeInTheDocument();
        expect(within(panel("Each month ahead")).queryByText("Salaries")).not.toBeInTheDocument();
    });

    it("asks the API for the months picked", async () => {
        const user = userEvent.setup();
        const asked: (string | null)[] = [];
        renderApp("/company/overview?tab=forecast", rana,
            http.get(forecastAt, ({ request }) => { asked.push(new URL(request.url).searchParams.get("months")); return HttpResponse.json(forecast); }),
            ...companyHandlers);

        await row("October 2026");
        await user.click(screen.getByRole("tab", { name: "6 months" }));
        await vi.waitFor(() => expect(asked).toEqual(["3", "6"]));
    });

    it("is a tab only for those who see the money", async () => {
        const asked: string[] = [];
        const noMoney = withPermissions(rana, { revoke: [P.FINANCIAL_VIEW] });
        renderApp("/company/overview?tab=forecast", noMoney,
            http.get(forecastAt, () => { asked.push("forecast"); return HttpResponse.json(forecast); }), ...companyHandlers);

        expect(await screen.findByText("What the company keeps")).toBeInTheDocument();
        expect(screen.queryByRole("tab", { name: "Forecast" })).not.toBeInTheDocument();
        expect(asked).toEqual([]);
    });
});
