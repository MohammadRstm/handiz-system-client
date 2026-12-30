import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { P } from "@/app/permissions/codes";
import { money } from "@/shared/format/money";
import { companyHandlers } from "@/test/fixtures/company";
import { pipeline, pipelineWithoutLeads } from "@/test/fixtures/pipeline";
import { personas, withPermissions } from "@/test/personas";
import { renderApp } from "@/test/renderApp";

const rana = personas.superAdmin;
const pipelineAt = "/api/finance/insights/company/pipeline";

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-15T09:00:00Z"));
});
afterEach(() => vi.useRealTimers());

/** A panel, by its title. */
const panel = (title: string) => screen.getByText(title, { selector: ".panel-title" }).closest(".panel") as HTMLElement;

/** A table's row, by a text in it. */
const row = async (text: string) => (await screen.findByText(text)).closest("tr") as HTMLElement;

describe("The company's pipeline", () => {
    it("shows the prices sent apart from agreed work, with the one to chase, as the API worked them out", async () => {
        renderApp("/company/overview?tab=pipeline", rana, http.get(pipelineAt, () => HttpResponse.json(pipeline)), ...companyHandlers);

        const faqra = await row("Faqra Chalet");
        expect(within(faqra).getByText(money.fmt(66_000))).toBeInTheDocument();
        expect(within(faqra).getByText(money.fmt(72_600))).toBeInTheDocument();
        expect(within(faqra).getByText("Chase")).toBeInTheDocument();
        expect(within(await row("Batroun Beach House")).queryByText("Chase")).not.toBeInTheDocument();
        expect(screen.getByText(/Variation order VO-2026-001/)).toBeInTheDocument();

        // the site with no price, and agreed work to invoice, each linking to the project
        const execution = panel("Execution");
        expect(within(execution).getByRole("link", { name: "Dbayeh Offices" })).toHaveAttribute("href", "/execution/projects/12?part=boqs");
        expect(within(within(execution).getByRole("table", { name: "Execution left to invoice" })).getByText(money.fmt(96_800))).toBeInTheDocument();
        expect(within(panel("Design")).getByText(/has no quotes/)).toBeInTheDocument();
        expect(screen.getByRole("note", { name: "How the pipeline is worked out" })).toHaveTextContent("Quoted revenue leaves TVA out");
    });

    it("lists the leads worth a look, linking to Lead Search, and says an existing client without naming it", async () => {
        renderApp("/company/overview?tab=pipeline", rana, http.get(pipelineAt, () => HttpResponse.json(pipeline)), ...companyHandlers);

        const jbeil = await row("Jbeil Public School");
        expect(within(jbeil).getByRole("link", { name: "Jbeil Public School" })).toHaveAttribute("href", "/leads/leads/1");
        expect(within(await row("Cedars Hotel Group")).getByText("An existing client")).toBeInTheDocument();
    });

    it("counts the open opportunities by stage, with a way to the board", async () => {
        renderApp("/company/overview?tab=pipeline", rana, http.get(pipelineAt, () => HttpResponse.json(pipeline)), ...companyHandlers);

        expect(await screen.findByText("2 late, 1 with no next step")).toBeInTheDocument();
        const board = panel("Opportunities");
        expect(board).toHaveTextContent(/Research3.*Contacted2.*Meeting3.*Proposal1/);
        expect(within(board).getByRole("link", { name: "Open the board" })).toHaveAttribute("href", "/leads/opportunities");
    });

    it("has no leads and no opportunities for someone who can't see Lead Search", async () => {
        renderApp("/company/overview?tab=pipeline", rana, http.get(pipelineAt, () => HttpResponse.json(pipelineWithoutLeads)), ...companyHandlers);

        expect(await screen.findByText("Faqra Chalet")).toBeInTheDocument();
        expect(screen.queryByRole("table", { name: "Leads" })).not.toBeInTheDocument();
        expect(screen.queryByText("Leads to answer")).not.toBeInTheDocument();
        expect(screen.queryByText("Open opportunities")).not.toBeInTheDocument();
        expect(screen.queryByRole("link", { name: "Open the board" })).not.toBeInTheDocument();
    });

    it("is a tab only for those who see the money", async () => {
        const asked: string[] = [];
        const noMoney = withPermissions(rana, { revoke: [P.FINANCIAL_VIEW] });
        renderApp("/company/overview?tab=pipeline", noMoney,
            http.get(pipelineAt, () => { asked.push("pipeline"); return HttpResponse.json(pipeline); }), ...companyHandlers);

        expect(await screen.findByText("What the company keeps")).toBeInTheDocument();
        expect(screen.queryByRole("tab", { name: "Pipeline" })).not.toBeInTheDocument();
        expect(asked).toEqual([]);
    });
});
