import { describe, expect, it, vi } from "vitest";
import { personas } from "@/test/personas";
import { permissionsOf } from "./permissions";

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
