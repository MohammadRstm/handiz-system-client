import { describe, expect, it } from "vitest";
import { permissionsOf } from "@/app/permissions/permissions";
import { personas } from "@/test/personas";
import { stepOf } from "../uiCommands";

const socialAdmin = permissionsOf(personas.socialAdmin);
const websiteAdmin = permissionsOf(personas.websiteAdmin);
const talentAdmin = permissionsOf(personas.talentAdmin);
const designAdmin = permissionsOf(personas.designAdmin);
const designEmployee = permissionsOf(personas.designEmployee);
const superAdmin = permissionsOf(personas.superAdmin);
const command = (fields: Record<string, unknown>) => ({ label: "It", id: null, domain: null, ...fields });
const surface = (name: string, fields: Record<string, unknown>, who: typeof superAdmin, current: "design" | "execution" | null = null) =>
    stepOf(command({ type: "open_surface", surface: name, ...fields }), who, current);
const go = (path: string) => ({ kind: "go", path, label: "It" });

describe("Proton opening what every area has", () => {
    it("opens the person's own profile form where their own profile is", () => {
        // an employee's in their business, an admin's in the company area, a service area's staff in their own area
        expect(surface("edit_my_profile", { domain: "design" }, designEmployee, "design")).toEqual(go("/design/profile?edit=1"));
        expect(surface("edit_my_profile", { domain: "design" }, designAdmin, "design")).toEqual(go("/company/profile?edit=1"));
        expect(surface("edit_my_profile", { domain: "social" }, socialAdmin)).toEqual(go("/social/profile?edit=1"));
        expect(surface("edit_my_profile", { domain: "website" }, websiteAdmin)).toEqual(go("/website/profile?edit=1"));
        expect(surface("edit_my_profile", { domain: "talent" }, talentAdmin)).toEqual(go("/talent/profile?edit=1"));
    });

    it("opens the chat group windows for whoever manages groups, in their own area", () => {
        expect(surface("new_chat_group", { domain: "design" }, superAdmin, "design")).toEqual(go("/design/messages?groups=new"));
        expect(surface("all_chat_groups", { domain: "design" }, superAdmin, "design")).toEqual(go("/design/messages?groups=all"));
        expect(surface("manage_chat_group", { domain: "design", itemId: 7 }, superAdmin, "design")).toEqual(go("/design/messages?managegroup=7"));
        // a super admin who holds a service area opens them there
        expect(surface("new_chat_group", { domain: "social" }, superAdmin)).toEqual(go("/social/messages?groups=new"));
    });

    it("refuses the chat group windows to someone who can't manage groups, and without the group", () => {
        for (const who of [designEmployee, designAdmin]) {
            expect(surface("new_chat_group", { domain: "design" }, who, "design")).toBeNull();
            expect(surface("all_chat_groups", { domain: "design" }, who, "design")).toBeNull();
            expect(surface("manage_chat_group", { domain: "design", itemId: 7 }, who, "design")).toBeNull();
        }
        expect(surface("manage_chat_group", { domain: "social" }, socialAdmin)).toBeNull();
        expect(surface("manage_chat_group", { domain: "design" }, superAdmin, "design")).toBeNull();
    });

    it("opens the pages every area has in a service area for its staff", () => {
        for (const [who, area] of [[socialAdmin, "social"], [websiteAdmin, "website"], [talentAdmin, "talent"]] as const) {
            for (const page of ["messages", "notifications", "help", "settings", "my_advances"]) {
                const path = page === "my_advances" ? "advances" : page;
                expect(stepOf(command({ type: "open_page", page, domain: area }), who, null)).toEqual(go(`/${area}/${path}`));
            }
        }
        // Proton's own pages are in the area that has the assistant
        expect(stepOf(command({ type: "open_page", page: "assistant", domain: "social" }), socialAdmin, null)).toEqual(go("/social/assistant"));
        expect(stepOf(command({ type: "open_page", page: "proton_changes", domain: "social" }), socialAdmin, null)).toEqual(go("/social/assistant?view=changes"));
        expect(stepOf(command({ type: "open_page", page: "proton_follow_ups", domain: "social" }), socialAdmin, null)).toEqual(go("/social/assistant?view=follow-ups"));
        // the settings sections a service area has
        expect(surface("settings_section", { domain: "website", settingsSection: "contact" }, websiteAdmin)).toEqual(go("/website/settings?section=contact"));
        expect(surface("settings_section", { domain: "social", settingsSection: "general" }, socialAdmin)).toEqual(go("/social/settings?section=general"));
        expect(surface("settings_section", { domain: "social", settingsSection: "media" }, socialAdmin)).toEqual(go("/social/settings?section=media"));
        expect(surface("settings_section", { domain: "talent", settingsSection: "finance" }, talentAdmin)).toBeNull();
        expect(surface("my_access", { domain: "social" }, socialAdmin)).toEqual(go("/social/profile?access=1"));
    });

    it("opens them for a Design employee in their business, and refuses another person's area", () => {
        expect(stepOf(command({ type: "open_page", page: "messages", domain: "design" }), designEmployee, "design")).toEqual(go("/design/messages"));
        expect(stepOf(command({ type: "open_page", page: "my_advances", domain: "design" }), designEmployee, "design")).toEqual(go("/design/advances"));
        expect(stepOf(command({ type: "open_page", page: "messages", domain: "social" }), designEmployee, "design")).toBeNull();
        expect(stepOf(command({ type: "open_page", page: "change_password" }), designEmployee, "design")).toEqual(go("/change-password"));
        expect(stepOf(command({ type: "open_page", page: "launcher" }), superAdmin, null)).toEqual(go("/company"));
    });
});
