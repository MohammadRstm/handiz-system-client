import { describe, expect, it } from "vitest";
import { permissionsOf } from "@/app/permissions/permissions";
import { personas } from "@/test/personas";
import { stepOf } from "../uiCommands";

const superAdmin = permissionsOf(personas.superAdmin);
const designAdmin = permissionsOf(personas.designAdmin);
const designEmployee = permissionsOf(personas.designEmployee);
const command = (fields: Record<string, unknown>) => ({ label: "It", id: null, domain: null, ...fields });
const go = (path: string) => ({ kind: "go", path, label: "It" });

describe("Proton opening the company area's records", () => {
    it("opens an invoice, a payment and a blocked change as their project's windows", () => {
        const record = (kind: string, id: number) => command({ type: "open_surface", surface: kind === "invoice" ? "view_invoice" : kind === "payment" ? "view_receipt" : "blocked_change", id: 7, itemId: id, domain: "design" });
        expect(stepOf(record("invoice", 3), superAdmin, null)).toEqual(go("/design/projects/7?invoice=3"));
        expect(stepOf(record("payment", 4), superAdmin, null)).toEqual(go("/design/projects/7?receipt=4"));
        expect(stepOf(record("blocked", 5), superAdmin, null)).toEqual(go("/design/projects/7?blocked=5"));
        // the same records by their own kinds, on the project they belong to
        for (const [kind, flag] of [["invoice", "invoice"], ["payment", "receipt"], ["blocked_change", "blocked"]] as const) {
            expect(stepOf(command({ type: "open_record", kind, id: 9, parentId: 7, domain: "design" }), superAdmin, null)).toEqual(go(`/design/projects/7?${flag}=9`));
            expect(stepOf(command({ type: "open_record", kind, id: 9, domain: "design" }), superAdmin, null)).toBeNull();
            expect(stepOf(command({ type: "open_record", kind, id: 9, parentId: 7, domain: "design" }), designEmployee, "design")).toBeNull();
        }
    });

    it("opens an expense, a one-off, a time off request, a holiday and a schedule on their pages, for those who see them", () => {
        const open = (kind: string, who = superAdmin) => stepOf(command({ type: "open_record", kind, id: 12 }), who, null);
        expect(open("company_expense")).toEqual(go("/company/overhead?edit=12"));
        expect(open("company_one_off_expense")).toEqual(go("/company/overhead?oneoff=12"));
        expect(open("time_off_request")).toEqual(go("/company/time-off?request=12"));
        expect(open("holiday")).toEqual(go("/company/calendar?holiday=12"));
        expect(open("schedule")).toEqual(go("/company/schedules?schedule=12"));
        for (const kind of ["company_expense", "company_one_off_expense", "time_off_request", "holiday", "schedule"]) {
            expect(open(kind, designAdmin)).toBeNull();
        }
    });
});

describe("Proton opening the company area's windows", () => {
    it("opens a draft invoice's editor, the support staff windows, an advance and a one-off expense", () => {
        const open = (surface: string, fields: Record<string, unknown> = {}, who = superAdmin) => stepOf(command({ type: "open_surface", surface, ...fields }), who, null);
        expect(open("edit_invoice", { id: 7, itemId: 3, domain: "design" })).toEqual(go("/design/projects/7?edit=3"));
        expect(open("edit_invoice", { id: 7, domain: "design" })).toBeNull();
        expect(open("add_support_staff")).toEqual(go("/company/overview?tab=people&addStaff=1"));
        expect(open("record_staff_time_off", { id: 9 })).toEqual(go("/company/overview?tab=people&staffOff=9"));
        expect(open("record_staff_time_off")).toBeNull();
        expect(open("give_salary_advance", { id: 9 })).toEqual(go("/company/salaries?person=9&give=1"));
        expect(open("add_company_one_off_expense")).toEqual(go("/company/overhead?add=one-off"));
    });

    it("opens none of them for a Design admin", () => {
        const open = (surface: string, fields: Record<string, unknown> = {}) => stepOf(command({ type: "open_surface", surface, ...fields }), designAdmin, "design");
        expect(open("add_support_staff")).toBeNull();
        expect(open("record_staff_time_off", { id: 9 })).toBeNull();
        expect(open("give_salary_advance", { id: 9 })).toBeNull();
        expect(open("add_company_one_off_expense")).toBeNull();
    });
});

describe("Proton opening the company area's pages", () => {
    const page = (fields: Record<string, unknown>, who = superAdmin, current: "design" | null = null) => stepOf(command({ type: "open_page", ...fields }), who, current);

    it("opens the billing tab on the overdue invoices, and Salaries on its advances or its year", () => {
        expect(page({ page: "financials", domain: "design", tab: "billing", option: "overdue" }, superAdmin, "design")).toEqual(go("/design/financials?tab=billing&overdue=1"));
        expect(page({ page: "financials", domain: "design", option: "overdue" }, superAdmin, "design")).toEqual(go("/design/financials?tab=billing&overdue=1"));
        // overdue means nothing on another tab
        expect(page({ page: "financials", domain: "design", tab: "costs", option: "overdue" }, superAdmin, "design")).toEqual(go("/design/financials?tab=costs"));
        expect(page({ page: "salaries", tab: "advances" })).toEqual(go("/company/salaries?view=advances"));
        expect(page({ page: "salaries", tab: "annual" })).toEqual(go("/company/salaries?view=year"));
        expect(page({ page: "salaries" })).toEqual(go("/company/salaries"));
        // on the month or year Proton names
        expect(page({ page: "salaries", year: 2026, month: 3 })).toEqual(go("/company/salaries?month=2026-03"));
        expect(page({ page: "salaries", tab: "annual", year: 2025 })).toEqual(go("/company/salaries?year=2025&view=year"));
    });

    it("opens the company's settings only for those who see the company", () => {
        expect(page({ page: "company_settings" })).toEqual(go("/company/settings"));
        expect(page({ page: "company_settings" }, designAdmin, "design")).toBeNull();
        expect(page({ page: "salaries", tab: "advances" }, designAdmin, "design")).toBeNull();
    });
});
