import { describe, expect, it } from "vitest";
import { permissionsOf } from "@/app/permissions/permissions";
import { personas } from "@/test/personas";
import { AREA_TARGETS } from "./records";
import { stepOf } from "./uiCommands";

const socialAdmin = permissionsOf(personas.socialAdmin);
const designAdmin = permissionsOf(personas.designAdmin);
const designEmployee = permissionsOf(personas.designEmployee);
const superAdmin = permissionsOf(personas.superAdmin);
const command = (fields: Record<string, unknown>) => ({ label: "It", id: null, domain: null, ...fields });

describe("Proton opening any record", () => {
    // the live failure of 16 December 2026: "open the campaign X" and "open the post Y" were refused
    it("opens a social media post, campaign and ad on their own pages", () => {
        expect(stepOf(command({ type: "open_record", kind: "social_post", id: 12, domain: "social" }), socialAdmin, null))
            .toEqual({ kind: "go", path: "/social/posts/12", label: "It" });
        expect(stepOf(command({ type: "open_record", kind: "social_campaign", id: 4, domain: "social" }), socialAdmin, null))
            .toEqual({ kind: "go", path: "/social/campaigns/4", label: "It" });
        // the ads are for those who run them
        expect(stepOf(command({ type: "open_record", kind: "social_ad", id: 2, domain: "social" }), superAdmin, "design"))
            .toEqual({ kind: "go", path: "/social/ads/2", label: "It" });
        expect(stepOf(command({ type: "open_record", kind: "social_ad", id: 2, domain: "social" }), socialAdmin, null)).toBeNull();
    });

    it("opens nothing for an area the person can't enter, a kind it doesn't know or a bad id", () => {
        expect(stepOf(command({ type: "open_record", kind: "social_post", id: 12, domain: "social" }), designAdmin, "design")).toBeNull();
        expect(stepOf(command({ type: "open_record", kind: "rocket", id: 12, domain: "social" }), socialAdmin, null)).toBeNull();
        expect(stepOf(command({ type: "open_record", kind: "social_post", id: -1, domain: "social" }), socialAdmin, null)).toBeNull();
        // a project has its own command
        expect(stepOf(command({ type: "open_record", kind: "project", id: 3, domain: "design" }), designAdmin, "design")).toBeNull();
    });

    it("keeps every area's targets apart: no two areas name the same window, record or page query", () => {
        for (const part of ["surfaces", "records", "pageQueries"] as const) {
            const keys = Object.values(AREA_TARGETS).flatMap((t) => Object.keys((t as Record<string, object | undefined>)[part] ?? {}));
            expect(keys.length).toBe(new Set(keys).size);
        }
    });
});

describe("Proton's pages every area has", () => {
    it("open in the service area Proton names, where that area has them", () => {
        expect(stepOf(command({ type: "open_page", page: "messages", domain: "social" }), socialAdmin, null))
            .toEqual({ kind: "go", path: "/social/messages", label: "It" });
        expect(stepOf(command({ type: "open_page", page: "proton_follow_ups", domain: "social" }), socialAdmin, null))
            .toEqual({ kind: "go", path: "/social/assistant?view=follow-ups", label: "It" });
        expect(stepOf(command({ type: "open_page", page: "notifications", domain: "talent" }), permissionsOf(personas.talentAdmin), null))
            .toEqual({ kind: "go", path: "/talent/notifications", label: "It" });
        // one notification, and help on a topic, keep what they open on there too
        expect(stepOf(command({ type: "open_page", page: "notifications", domain: "social", itemId: 5 }), socialAdmin, null))
            .toEqual({ kind: "go", path: "/social/notifications?open=5", label: "It" });
        expect(stepOf(command({ type: "open_page", page: "help", domain: "social", helpTopic: "billing" }), socialAdmin, null))
            .toEqual({ kind: "go", path: "/social/help?topic=billing", label: "It" });
        // the Talent area has no Proton page of its own
        expect(stepOf(command({ type: "open_page", page: "assistant", domain: "talent" }), permissionsOf(personas.talentAdmin), null)).toBeNull();
        // nor does a Design admin enter the Social media area
        expect(stepOf(command({ type: "open_page", page: "messages", domain: "social" }), designAdmin, "design")).toBeNull();
    });

    it("open the new pages: a Design employee's Log hours and requirements, the Social media area's staff and settings", () => {
        expect(stepOf(command({ type: "open_page", page: "log_hours", domain: "design" }), designEmployee, "design"))
            .toEqual({ kind: "go", path: "/design/log-hours", label: "It" });
        expect(stepOf(command({ type: "open_page", page: "requirements", domain: "design" }), designEmployee, "design"))
            .toEqual({ kind: "go", path: "/design/requirements", label: "It" });
        expect(stepOf(command({ type: "open_page", page: "social_settings" }), socialAdmin, null))
            .toEqual({ kind: "go", path: "/social/settings", label: "It" });
        expect(stepOf(command({ type: "open_page", page: "proton_follow_ups", domain: "design" }), designAdmin, "design"))
            .toEqual({ kind: "go", path: "/design/assistant?view=follow-ups", label: "It" });
    });

    it("open a chat and a settings section in a service area's own pages", () => {
        expect(stepOf(command({ type: "open_surface", surface: "message_person", id: 9, domain: "social" }), socialAdmin, null))
            .toEqual({ kind: "go", path: "/social/messages?with=9", label: "It" });
        expect(stepOf(command({ type: "open_surface", surface: "settings_section", settingsSection: "general", domain: "social" }), socialAdmin, null))
            .toEqual({ kind: "go", path: "/social/settings?section=general", label: "It" });
        // a business's section isn't in a service area's settings
        expect(stepOf(command({ type: "open_surface", surface: "settings_section", settingsSection: "finance", domain: "social" }), socialAdmin, null)).toBeNull();
    });

    it("open the log work window on a project, a day and overtime", () => {
        expect(stepOf(command({ type: "open_surface", surface: "log_work", id: 7, domain: "design", day: "2026-12-15", option: "overtime" }), designEmployee, "design"))
            .toEqual({ kind: "log_work", label: "It", options: { projectId: 7, date: "2026-12-15", overtime: true } });
    });
});
