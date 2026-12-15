import { screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { personas } from "@/test/personas";
import { renderApp } from "@/test/renderApp";

/** A lead's own branding (Settings → Branding), as GET /api/company/branding gives it. */
const bad = http.get("/api/company/branding", () => HttpResponse.json({
    name: "BAD.", hasLogo: false, logoFileId: null, supportWhatsApp: "96171317958",
    look: { theme: "monochrome", orbStyle: "greyscale", signInPictureFileId: 71, backgroundMarkFileId: 72 },
}));

const root = document.documentElement;

describe("A company's own branding", () => {
    it("changes nothing until it is set: the app's name, its colours and the plain sign-in page", async () => {
        renderApp("/login", null);
        expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
        expect(screen.getAllByText("ID InDetails").length).toBeGreaterThan(0);
        expect(root.hasAttribute("data-brand")).toBe(false);
        expect(root.hasAttribute("data-orb")).toBe(false);
        expect(screen.queryByTestId("sign-in-picture")).not.toBeInTheDocument();
        expect(document.querySelector(".brand-backdrop")).toBeNull();
    });

    it("names the app, colours it and puts its picture and mark on the sign-in page", async () => {
        renderApp("/login", null, bad);
        expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
        await waitFor(() => expect(root.getAttribute("data-brand")).toBe("monochrome"));
        expect(root.getAttribute("data-orb")).toBe("greyscale");
        expect(document.title).toBe("BAD.");
        expect(screen.getAllByText("BAD.").length).toBeGreaterThan(0);
        expect(screen.queryByText("ID InDetails")).not.toBeInTheDocument();
        expect(screen.getByTestId("sign-in-picture").style.backgroundImage).toContain("/api/company/sign-in-picture?v=71");
        expect(document.querySelector(".brand-backdrop img")).toHaveAttribute("src", "/api/company/background-mark?v=72");
        expect(screen.getByRole("link", { name: "WhatsApp the developer" }).getAttribute("href")).toContain(encodeURIComponent("Contact the developer (BAD.)"));
    });

    it("puts its mark behind the launcher instead of the company's own", async () => {
        renderApp("/company", personas.superAdmin, bad);
        expect(await screen.findByRole("heading", { level: 1, name: /^Good (morning|afternoon|evening), Rana$/ })).toBeInTheDocument();
        await waitFor(() => expect(document.querySelector(".brand-backdrop img")).toHaveAttribute("src", "/api/company/background-mark?v=72"));
        expect(document.querySelector(".launch-ring")).toBeNull();
        expect(document.querySelector(".launch-backdrop-name")).toBeNull();
    });
});
