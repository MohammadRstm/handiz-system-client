import { describe, expect, it } from "vitest";
import { permissionsOf } from "@/app/permissions/permissions";
import { personas } from "@/test/personas";
import { stepOf } from "../uiCommands";

const superAdmin = permissionsOf(personas.superAdmin);
const designAdmin = permissionsOf(personas.designAdmin);
const designEmployee = permissionsOf(personas.designEmployee);
const executionEmployee = permissionsOf(personas.executionEmployee);
const command = (fields: Record<string, unknown>) => ({ label: "It", id: null, domain: "design", ...fields });
const surface = (fields: Record<string, unknown>, who = superAdmin) => stepOf(command({ type: "open_surface", id: 4, ...fields }), who, "design");
const record = (fields: Record<string, unknown>, who = superAdmin) => stepOf(command({ type: "open_record", ...fields }), who, "design");
const page = (fields: Record<string, unknown>, who = designEmployee) => stepOf(command({ type: "open_page", ...fields }), who, "design");

describe("Proton opening Design's windows", () => {
    it("opens the departments' windows on a client project's Financials tab, for those who see its money", () => {
        expect(surface({ surface: "department_shares" })).toMatchObject({ path: "/design/projects/4?tab=financials&departments=shares" });
        expect(surface({ surface: "departments_history" })).toMatchObject({ path: "/design/projects/4?tab=financials&departments=history" });
        expect(surface({ surface: "plan_hours" })).toMatchObject({ path: "/design/projects/4?tab=financials&departments=plan" });
        expect(surface({ surface: "department_cost", itemId: 3 })).toMatchObject({ path: "/design/projects/4?tab=financials&department=3" });
        // a Design admin has no money: no shares, no history, no cost; its planned hours are on the Analytics tab
        expect(surface({ surface: "department_shares" }, designAdmin)).toBeNull();
        expect(surface({ surface: "departments_history" }, designAdmin)).toBeNull();
        expect(surface({ surface: "department_cost", itemId: 3 }, designAdmin)).toBeNull();
        expect(surface({ surface: "plan_hours" }, designAdmin)).toMatchObject({ path: "/design/projects/4?tab=analytics&departments=plan" });
        // an employee has none of them, and a team is named
        expect(surface({ surface: "plan_hours" }, designEmployee)).toBeNull();
        expect(surface({ surface: "department_cost" })).toBeNull();
    });

    it("opens a contributor's drawer, a BOA row and a file's rename on their tabs", () => {
        expect(surface({ surface: "project_contributor", itemId: 11 })).toMatchObject({ path: "/design/projects/4?tab=contributors&contributor=11" });
        expect(surface({ surface: "project_contributor" })).toBeNull();
        expect(surface({ surface: "project_contributor", itemId: 11 }, designEmployee)).toBeNull();
        expect(surface({ surface: "boa_entry" })).toMatchObject({ path: "/design/projects/4?tab=boa&boa=new" });
        expect(surface({ surface: "boa_entry", itemId: 6 })).toMatchObject({ path: "/design/projects/4?tab=boa&boa=6" });
        expect(surface({ surface: "boa_entry" }, designAdmin)).toBeNull();
        expect(surface({ surface: "rename_project_file", itemId: 9 })).toMatchObject({ path: "/design/projects/4?tab=files&rename=9" });
        expect(surface({ surface: "rename_project_file" })).toBeNull();
        // Design's only: an Execution site has none of these
        expect(stepOf(command({ type: "open_surface", surface: "boa_entry", id: 4, domain: "execution" }), superAdmin, "execution")).toBeNull();
    });

    it("opens the time off request for a Design employee only", () => {
        expect(surface({ surface: "request_time_off", id: null }, designEmployee)).toMatchObject({ path: "/design/time-off?new=1" });
        expect(surface({ surface: "request_time_off", id: null }, superAdmin)).toBeNull();
        expect(stepOf(command({ type: "open_surface", surface: "request_time_off", id: null, domain: "execution" }), executionEmployee, "execution")).toBeNull();
    });
});

describe("Proton opening Design's records", () => {
    it("opens a work entry on its person's page, or on the employee's own profile", () => {
        expect(record({ kind: "work_entry", id: 31, parentId: 6 })).toMatchObject({ path: "/design/people/6?entry=31" });
        expect(record({ kind: "work_entry", id: 31, parentId: 6 }, designEmployee)).toMatchObject({ path: "/design/profile?entry=31" });
        expect(record({ kind: "work_entry", id: 31, parentId: 6 }, executionEmployee)).toBeNull();
    });

    it("opens a requirement on its project's Requirements tab, or on the employee's own list without a project", () => {
        expect(record({ kind: "requirement", id: 5, parentId: 4 })).toMatchObject({ path: "/design/projects/4?tab=requirements&requirement=5" });
        expect(record({ kind: "requirement", id: 5, parentId: 4 }, designEmployee)).toMatchObject({ path: "/design/projects/4?tab=requirements&requirement=5" });
        expect(record({ kind: "requirement", id: 5, parentId: null }, designEmployee)).toMatchObject({ path: "/design/requirements" });
    });

    it("opens a meeting on the Calendar and a variation order on its project's VOs tab, for those who see them", () => {
        expect(record({ kind: "meeting", id: 8, parentId: 4 })).toMatchObject({ path: "/design/calendar?meeting=8" });
        expect(record({ kind: "meeting", id: 8, parentId: 4 }, designEmployee)).toMatchObject({ path: "/design/calendar?meeting=8" });
        expect(record({ kind: "design_vo", id: 2, parentId: 4 })).toMatchObject({ path: "/design/projects/4?tab=vos&view=2" });
        expect(record({ kind: "design_vo", id: 2, parentId: 4 }, designAdmin)).toBeNull();
        expect(record({ kind: "design_vo", id: 2, parentId: null })).toBeNull();
    });
});

describe("Proton opening Design's own pages", () => {
    it("opens one project's work and requirements, and the Home page", () => {
        expect(page({ page: "my_work", parentId: 4 })).toMatchObject({ path: "/design/my-work?project=4" });
        expect(page({ page: "my_work" })).toMatchObject({ path: "/design/my-work" });
        expect(page({ page: "requirements", parentId: 4 })).toMatchObject({ path: "/design/requirements?project=4" });
        expect(page({ page: "log_hours" })).toMatchObject({ path: "/design/log-hours" });
        // an admin has no hours of their own
        expect(page({ page: "my_work", parentId: 4 }, designAdmin)).toBeNull();
    });
});
