import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { STARTING_CATEGORIES, type CategoryDomain } from "@/domains/shared/finance/expenseCategoriesApi";

/**
 * The mock API every test talks to. Tests add their own handlers with `server.use(...)`, which come first. The few here
 * answer what many pages ask in passing: no month is reopened for logging unless a test says so, each business has
 * the expense categories it started with, the company's cash book has nothing in it (Settings › Finance), Higgsfield
 * isn't set up for the Library, and this is not the demo server (its address doesn't exist, as in production).
 */
export const server = setupServer(
    http.get("/api/demo", () => HttpResponse.json({ type: "not_found", code: "not_found", message: "Not found." }, { status: 404 })),
    http.get("/api/reopened-months", () => HttpResponse.json([])),
    // the Accounts page asks which figures the platforms give: never asked, unless a test says otherwise
    http.get("/api/social/analytics/metric-checks", () => HttpResponse.json({ configured: true, checkedAt: null, metrics: [] })),
    // the Library asks what Higgsfield is making: it isn't set up, unless a test says otherwise
    http.get("/api/social/generations", () => HttpResponse.json({ items: [], available: false, canMake: true, month: null, kinds: [], durations: [5, 10] })),
    http.get("/api/company/cash/:year", ({ params }) => HttpResponse.json({
        year: +String(params.year), firstYear: 2027, opening: null, openingSet: false, reason: null, setBy: null, setAt: null, lastClosing: null, adjustments: [],
    })),
    http.get("/api/expense-categories", ({ request }) => {
        const domain = (new URL(request.url).searchParams.get("domain") ?? "design") as CategoryDomain;
        return HttpResponse.json((STARTING_CATEGORIES[domain] ?? []).map((c, i) => ({ id: i + 1, domain, code: c.value, name: c.label, sortOrder: i, removable: null })));
    }),
);
