import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { stepOf } from "@/domains/shared/proton/uiCommands";
import { projectWork, projectWorkHandlers } from "@/test/fixtures/project";
import { personas } from "@/test/personas";
import { renderApp } from "@/test/renderApp";
import { P } from "./codes";
import { permissionsOf } from "./permissions";
import { shownPermissions } from "./shownDomains";

// the real list, not the tests' (src/test/setup.ts shows both businesses)
vi.unmock("@/app/permissions/shownDomains");

describe("the businesses the demo shows", () => {
    it("never offers Execution, even to someone the API lets in", () => {
        const superAdmin = permissionsOf(personas.superAdmin);
        expect(superAdmin.visibleDomains).toEqual(["design"]);
        expect(superAdmin.canSeeDomain("execution")).toBe(false);

        const siteStaff = permissionsOf(personas.executionEmployee);
        expect(siteStaff.visibleDomains).toEqual([]);
    });
});

describe("the BOA, which the demo leaves out", () => {
    it("is nobody's to keep, and no list of permissions names it", () => {
        expect(personas.superAdmin.permissions).toContain(P.BOA_MANAGE);
        const superAdmin = permissionsOf(personas.superAdmin);
        expect(superAdmin.has(P.BOA_MANAGE)).toBe(false);
        expect(superAdmin.has(P.CLIENT_PORTAL_MANAGE)).toBe(true);
        expect(superAdmin.count).toBe(new Set(personas.superAdmin.permissions).size - 1);
        expect(shownPermissions([{ code: P.BOA_MANAGE }, { code: P.CLIENT_PORTAL_MANAGE }])).toEqual([{ code: P.CLIENT_PORTAL_MANAGE }]);
    });

    it("has no tab on a Design project, even from a link to it, and Proton opens no row of it", async () => {
        renderApp(`/design/projects/${projectWork.project.id}?tab=boa`, personas.superAdmin, ...projectWorkHandlers);
        expect(await screen.findByRole("tab", { name: /Project files/ })).toBeInTheDocument();
        expect(screen.queryByRole("tab", { name: "BOA" })).toBeNull();
        expect(screen.getByRole("tab", { selected: true })).toHaveAccessibleName(/Financials/);
        expect(stepOf({ type: "open_surface", label: "It", surface: "boa_entry", id: 4, domain: "design" }, permissionsOf(personas.superAdmin), "design")).toBeNull();
    });
});
