import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import type { Schemas } from "@/api/types";
import { settingsHandlers } from "@/test/fixtures/settings";
import { personas } from "@/test/personas";
import { renderApp } from "@/test/renderApp";

type Fact = Schemas["ProtonCompanyFactResponse"];

const south: Fact = { id: "a1b2", text: "We never take projects in the South.", audience: "everyone", domain: null, savedBy: "Rana", savedAt: "2026-12-15T09:00:00Z" };
const rate: Fact = { id: "c3d4", text: "Supervision is 12% above 150,000 USD.", audience: "money", domain: "execution", savedBy: "Rana", savedAt: "2026-12-15T09:05:00Z" };

/** The company facts API in memory, keeping each write; the caller manages the list or only reads it. */
function factsApi(facts: Fact[], canManage: boolean) {
    const calls: { call: string; body?: unknown }[] = [];
    const handlers = [
        http.get("/api/proton/company-facts", () => HttpResponse.json({ facts, maxFacts: 40, maxChars: 6000, usedChars: 0, canManage })),
        http.post("/api/proton/company-facts", async ({ request }) => {
            const body = (await request.json()) as { text: string; audience: "everyone" | "money"; domain: string | null };
            calls.push({ call: "POST", body });
            const fact: Fact = { id: "e5f6", ...body, savedBy: "Rana", savedAt: "2026-12-15T10:00:00Z" };
            facts = [...facts, fact];
            return HttpResponse.json(fact, { status: 201 });
        }),
        http.delete("/api/proton/company-facts/:id", ({ params }) => {
            calls.push({ call: `DELETE ${String(params.id)}` });
            facts = facts.filter((f) => f.id !== params.id);
            return new HttpResponse(null, { status: 204 });
        }),
    ];
    return { calls, handlers };
}

const page = "/design/settings?section=general";

describe("what Proton knows about the company, in Settings › Company", () => {
    it("lists each fact with who it is told to, and adds one for those who see the money", async () => {
        const api = factsApi([south, rate], true);
        renderApp(page, personas.superAdmin, ...api.handlers, ...settingsHandlers);
        expect(await screen.findByText("What Proton knows about the company")).toBeInTheDocument();
        expect(await screen.findByText(south.text)).toBeInTheDocument();
        expect(screen.getByText(/Everyone who uses Proton · saved by Rana/)).toBeInTheDocument();
        expect(screen.getByText(/Only those who see the money, in Execution/)).toBeInTheDocument();
        expect(screen.getByText("2 of 40 facts.")).toBeInTheDocument();

        await userEvent.click(screen.getByRole("button", { name: "Add a fact" }));
        await userEvent.click(screen.getByRole("button", { name: "Save" }));
        expect(screen.getByText("Write the fact.")).toBeInTheDocument();
        expect(api.calls).toEqual([]);

        await userEvent.type(screen.getByLabelText("The fact"), "Design projects aim for a 20% margin.");
        await userEvent.click(within(screen.getByRole("tablist", { name: "Told to" })).getByRole("tab", { name: "Only those who see the money" }));
        await userEvent.click(screen.getByRole("button", { name: "Save" }));
        await waitFor(() => expect(api.calls).toContainEqual({ call: "POST", body: { text: "Design projects aim for a 20% margin.", audience: "money", domain: null } }));
        expect(await screen.findByText("Design projects aim for a 20% margin.")).toBeInTheDocument();
    });

    it("removes a fact", async () => {
        const api = factsApi([south], true);
        renderApp(page, personas.superAdmin, ...api.handlers, ...settingsHandlers);
        await userEvent.click(await screen.findByRole("button", { name: `Remove "${south.text}"` }));
        await waitFor(() => expect(api.calls).toContainEqual({ call: "DELETE a1b2" }));
        expect(await screen.findByText(/Nothing yet\. Add a fact/)).toBeInTheDocument();
    });

    it("shows someone who only reads the facts Proton tells them, with nothing to change", async () => {
        const api = factsApi([south], false);
        renderApp(page, personas.designAdmin, ...api.handlers, ...settingsHandlers);
        expect(await screen.findByText(south.text)).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Add a fact" })).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /Remove/ })).not.toBeInTheDocument();
    });
});
