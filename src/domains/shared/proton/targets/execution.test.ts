import { describe, expect, it } from "vitest";
import { P } from "@/app/permissions/codes";
import { permissionsOf } from "@/app/permissions/permissions";
import { personas, withPermissions } from "@/test/personas";
import { stepOf } from "../uiCommands";

const executionAdmin = permissionsOf(personas.executionAdmin);
// money and pricing are super admins' by default
const superAdmin = permissionsOf(personas.superAdmin);
const executionEmployee = permissionsOf(personas.executionEmployee);
const designAdmin = permissionsOf(personas.designAdmin);
// a BOQ author: writes drafts, has no site list or pricing
const author = permissionsOf(withPermissions(personas.executionEmployee, { grant: [P.BOQ_CREATE], revoke: [P.PROJECT_VIEW] }));

const surface = (surfaceName: string, fields: Record<string, unknown> = {}) =>
    ({ type: "open_surface", surface: surfaceName, id: 7, domain: "execution", label: "It", ...fields });
const path = (command: unknown, p = executionAdmin) => {
    const step = stepOf(command, p, "execution");
    return step && "path" in step ? step.path : null;
};

describe("Proton opening an Execution site's windows", () => {
    it("opens the add expenses sheet for whoever may add, and not for the rest", () => {
        expect(path(surface("new_site_expense"))).toBe("/execution/projects/7?tab=financials&part=expenses&view=expenses&materials=add");
        expect(path(surface("new_site_expense"), executionEmployee)).toBeNull();
        expect(path(surface("new_site_expense", { domain: "design" }), designAdmin)).toBeNull();
    });

    it("opens a week of ground labour by a day, or this week", () => {
        expect(path(surface("labour_week", { day: "2026-12-10" }))).toBe("/execution/projects/7?tab=financials&part=expenses&view=labour&labour=2026-12-10");
        expect(path(surface("labour_week"))).toBe("/execution/projects/7?tab=financials&part=expenses&view=labour&labour=current");
        expect(path(surface("labour_week", { day: "not-a-day" }))).toBe("/execution/projects/7?tab=financials&part=expenses&view=labour&labour=current");
        expect(path(surface("labour_week", { domain: "design" }), designAdmin)).toBeNull();
    });

    it("opens a BOQ in its editor on the site, or on an author's own sites page", () => {
        expect(path(surface("view_boq", { itemId: 3 }), superAdmin)).toBe("/execution/projects/7?tab=financials&part=boqs&boq=3");
        expect(path(surface("view_boq", { itemId: 3 }), author)).toBe("/execution/boq-sites/7?boq=3");
        expect(path(surface("view_boq"), superAdmin)).toBeNull();
        expect(path(surface("view_boq", { itemId: 3, domain: "design" }), designAdmin)).toBeNull();
    });

    it("opens who oversees the site for whoever may edit it", () => {
        expect(path(surface("site_staff"))).toBe("/execution/projects/7?tab=financials&part=staff&staff=edit");
        expect(path(surface("site_staff"), executionEmployee)).toBeNull();
    });

    it("opens the windows that start a BOQ, a client BOQ and a VO", () => {
        expect(path(surface("new_boq_draft"), superAdmin)).toBe("/execution/projects/7?tab=financials&part=boqs&boq=new-draft");
        expect(path(surface("new_client_boq"), superAdmin)).toBe("/execution/projects/7?tab=financials&part=boqs&boq=new-client");
        expect(path(surface("new_site_vo"), superAdmin)).toBe("/execution/projects/7?tab=financials&part=boqs&boq=new-vo");
        // an engineer without pricing starts drafts only
        expect(path(surface("new_client_boq"), executionEmployee)).toBeNull();
        expect(path(surface("new_site_vo"), executionEmployee)).toBeNull();
        expect(path(surface("new_boq_draft"), executionEmployee)).toBeNull();
    });

    it("sends a BOQ author to their own page for the site, for drafts only", () => {
        expect(path(surface("new_boq_draft"), author)).toBe("/execution/boq-sites/7?boq=new-draft");
        expect(path(surface("new_client_boq"), author)).toBeNull();
    });

    it("opens the send window on a BOQ, for the site's pricing managers", () => {
        expect(path(surface("send_boq", { itemId: 31 }), superAdmin)).toBe("/execution/projects/7?tab=financials&part=boqs&boq=31&boqsend=1");
        expect(path(surface("send_boq"), superAdmin)).toBeNull();
        expect(path(surface("send_boq", { itemId: 31 }), executionEmployee)).toBeNull();
    });

    it("opens the move to pocket money form, with the round-off when asked", () => {
        expect(path(surface("to_pocket"), superAdmin)).toBe("/execution/projects/7?money=to-pocket");
        expect(path(surface("to_pocket", { option: "round_off" }), superAdmin)).toBe("/execution/projects/7?money=to-pocket&round=1");
        expect(path(surface("to_pocket"), executionEmployee)).toBeNull();
    });
});

describe("Proton opening a BOQ", () => {
    const record = (parentId: number | null, id = 31) => ({ type: "open_record", kind: "boq", id, parentId, domain: "execution", label: "It" });

    it("opens the BOQ's editor on its site, or on an author's own page for it", () => {
        expect(path(record(7))).toBe("/execution/projects/7?tab=financials&part=boqs&boq=31");
        expect(path(record(7), author)).toBe("/execution/boq-sites/7?boq=31");
    });

    it("needs the site it belongs to, and a business the person is in", () => {
        expect(path(record(null))).toBeNull();
        expect(path({ ...record(7), domain: "design" }, designAdmin)).toBeNull();
    });
});
