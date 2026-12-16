import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { http } from "@/api/http";
import { keys } from "@/api/keys";
import type { Schemas } from "@/api/types";

export type CashForecast = Schemas["CashForecastResponse"];
export type ForecastCase = Schemas["ForecastCase"];
export type ForecastFigures = Schemas["ForecastFiguresResponse"];

/** How many months after this one can be shown. The API takes 1 to 6 and shows 3 unless asked. */
export const FORECAST_MONTHS = [1, 3, 6] as const;
export type ForecastMonths = (typeof FORECAST_MONTHS)[number];

/** The three cases in plain words, in the API's order. */
export const CASES: Record<ForecastCase, string> = {
    expected: "Expected",
    cautious: "Cautious",
    worse: "Worse",
};

/**
 * The company's cash this month and the months ahead, in three cases, and what clients owe (financial:view and
 * company:view). The company's salary total is in it only for those who see Salaries.
 */
export function useCashForecast(months: ForecastMonths, enabled = true) {
    return useQuery({
        queryKey: keys.finance.forecast(months),
        queryFn: async () => (await http.get<CashForecast>("/finance/insights/company/forecast", { params: { months } })).data,
        enabled,
        // another number of months keeps the last figures up while it loads
        placeholderData: keepPreviousData,
    });
}
