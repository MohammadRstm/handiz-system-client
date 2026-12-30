import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { P } from "@/app/permissions/codes";
import { enquiryRowOf, liveEnquiries } from "@/domains/social/enquiries/enquiriesTestKit";
import { liveLeads } from "@/domains/social/leads/leadsTestKit";
import { fixtures } from "@/test/fixtures";
import { personas, withPermissions } from "@/test/personas";
import { renderApp } from "@/test/renderApp";
import { liveLeadSearch } from "../leadSearchTestKit";
import { liveOpportunities, opportunitiesPath, opportunityOf, opportunityRowOf } from "./opportunitiesTestKit";

const boss = personas.superAdmin;
// given only the view permission by hand: sees the board, changes nothing
const reader = withPermissions(personas.designAdmin, { grant: [P.OPPORTUNITY_VIEW] });

const column = (name: string) => within(screen.getByRole("region", { name }));

describe("the opportunity board", () => {
    it("puts each open opportunity in its stage's column, and marks the late ones and those with nothing planned", async () => {
        const live = liveOpportunities([
            opportunityRowOf(1, { stage: "research", nextStep: null, nextStepOn: null }),
            opportunityRowOf(2, { stage: "proposal", late: true, nextStepOn: "2026-12-20" }),
        ]);
        renderApp("/leads/opportunities", boss, ...live.handlers);
        expect(await screen.findByRole("heading", { name: "Opportunities" })).toBeInTheDocument();
        const card = within(await screen.findByRole("region", { name: "Research" })).getByRole("link");
        expect(card).toHaveAttribute("href", "/leads/opportunities/1");
        expect(card).toHaveTextContent("Cedar School 1");
        expect(card).toHaveTextContent("Beirut, Lebanon");
        expect(card).toHaveTextContent("No next step");
        expect(card).toHaveTextContent("Rana Test");
        expect(column("Proposal").getByText(/^Late, /)).toBeInTheDocument();
        expect(column("Meeting").getByText("None")).toBeInTheDocument();
        expect(live.box.asked[0]).toEqual({ page: "1", pageSize: "100" });
    });

    it("shows how many reached each stage this month, as the API counted them", async () => {
        const live = liveOpportunities();
        renderApp("/leads/opportunities", boss, ...live.handlers);
        expect(await screen.findByText("Meetings this month")).toBeInTheDocument();
        for (const [label, value] of [["Contacted this month", "6"], ["Meetings this month", "4"], ["Proposals this month", "3"], ["Won this month", "2"]]) {
            await waitFor(() => expect(screen.getByText(label).closest(".kpi")).toHaveTextContent(value));
        }
    });

    it("asks for the late ones, one owner's, one source's and a search", async () => {
        const live = liveOpportunities([opportunityRowOf(1)]);
        renderApp("/leads/opportunities", boss, ...live.handlers);
        await userEvent.click(await screen.findByRole("button", { name: /^Late/ }));
        await waitFor(() => expect(live.box.asked.at(-1)).toEqual({ late: "true", page: "1", pageSize: "100" }));
        await userEvent.click(screen.getByRole("button", { name: /^No next step/ }));
        await waitFor(() => expect(live.box.asked.at(-1)).toEqual({ withoutNextStep: "true", page: "1", pageSize: "100" }));
        await userEvent.click(screen.getByRole("button", { name: /^Open/ }));
        await userEvent.click(screen.getByRole("button", { name: "Owner" }));
        await userEvent.click(await screen.findByRole("option", { name: "Omar Said" }));
        await waitFor(() => expect(live.box.asked.at(-1)).toMatchObject({ ownerId: "12" }));
        await userEvent.click(screen.getByRole("button", { name: "How it was found" }));
        await userEvent.click(await screen.findByRole("option", { name: "Referral" }));
        await userEvent.type(screen.getByLabelText("Find an opportunity"), "cedar");
        await waitFor(() => expect(live.box.asked.at(-1)).toEqual({ ownerId: "12", source: "referral", search: "cedar", page: "1", pageSize: "100" }));
    });

    it("lists the won and lost ones with why a lost one was", async () => {
        const live = liveOpportunities([opportunityRowOf(3, { stage: "lost", lostReason: "price", closedAt: "2026-12-12T09:00:00Z", nextStep: null, nextStepOn: null })]);
        renderApp("/leads/opportunities", boss, ...live.handlers);
        await userEvent.click(await screen.findByRole("button", { name: "Won and lost" }));
        const row = await screen.findByRole("row", { name: /Cedar School 3/ });
        expect(row).toHaveTextContent("Lost");
        expect(row).toHaveTextContent("Price");
        expect(live.box.asked.at(-1)).toMatchObject({ show: "closed" });
    });

    it("adds one by hand, once it says what the work is, who it is for and how it was found", async () => {
        const live = liveOpportunities();
        renderApp("/leads/opportunities", boss, ...live.handlers);
        await userEvent.click(await screen.findByRole("button", { name: "New opportunity" }));
        const form = await screen.findByRole("dialog", { name: "New opportunity" });
        await userEvent.click(within(form).getByRole("button", { name: "Add" }));
        expect(await within(form).findByText("Say how it was found.")).toBeInTheDocument();
        expect(live.box.created).toHaveLength(0);

        await userEvent.type(within(form).getByLabelText(/The work/), "New campus");
        await userEvent.type(within(form).getByLabelText(/Company or person/), "Cedar School");
        await userEvent.click(within(form).getByRole("button", { name: "How it was found" }));
        await userEvent.click(await screen.findByRole("option", { name: "Partner" }));
        await userEvent.type(within(form).getByLabelText("Next step"), "Call the office");
        await userEvent.click(within(form).getByRole("button", { name: "Add" }));
        await waitFor(() => expect(live.box.created).toHaveLength(1));
        expect(live.box.created[0]).toEqual({
            leadId: null, websiteEnquiryId: null, socialLeadId: null, ownerId: boss.id, stage: "research", nextStep: { text: "Call the office", on: null },
            details: { name: "New campus", organisation: "Cedar School", service: null, market: null, city: null, source: "partner", introducedBy: null },
        });
        // and opens it
        await waitFor(() => expect(window.location.pathname).toBe("/leads/opportunities/1"));
    });

    it("lets someone who may only look see the board, and add nothing", async () => {
        const live = liveOpportunities([opportunityRowOf(1)]);
        renderApp("/leads/opportunities", reader, ...live.handlers);
        expect(await screen.findByRole("link", { name: /Cedar School 1/ })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "New opportunity" })).toBeNull();
    });

    it("isn't open to someone who only sees Lead Search", async () => {
        const live = liveOpportunities();
        renderApp("/leads/opportunities", withPermissions(personas.designAdmin, { grant: [P.LEAD_SEARCH_VIEW] }), ...live.handlers);
        expect(await screen.findByText("You don't have access to this page")).toBeInTheDocument();
        expect(live.box.asked).toHaveLength(0);
    });
});

describe("an opportunity's page", () => {
    const open = async (live: ReturnType<typeof liveOpportunities>, person = boss) => {
        renderApp("/leads/opportunities/1", person, ...live.handlers);
        expect(await screen.findByRole("heading", { name: "New campus" })).toBeInTheDocument();
    };

    it("shows the work, who to talk to and everything that happened, and other open work for the same company", async () => {
        const live = liveOpportunities();
        live.box.one = opportunityOf(1, { introducedBy: "Karim at the ministry", sameCompany: [{ id: 5, name: "Cedar gym", stage: "meeting" }] });
        await open(live);
        expect(screen.getByRole("link", { name: "Cedar gym" })).toHaveAttribute("href", "/leads/opportunities/5");
        expect(screen.getByText("Karim at the ministry")).toBeInTheDocument();
        expect(screen.getByRole("link", { name: "hala@cedar.test" })).toHaveAttribute("href", "mailto:hala@cedar.test");
        expect(screen.getByText("Research to Contacted")).toBeInTheDocument();
        expect(screen.getByText("They want a proposal in January.")).toBeInTheDocument();
        // a day in the history reads as one, not as the API's key
        expect(screen.queryByText(/2026-12-10/)).toBeNull();
    });

    it("links the enquiry it was made from", async () => {
        const live = liveOpportunities();
        live.box.one = opportunityOf(1, { madeFrom: { kind: "enquiry", id: 8 } }, { source: "enquiry" });
        await open(live);
        expect(screen.getByRole("link", { name: "Website enquiry" })).toHaveAttribute("href", "/social/enquiries?enquiry=8");
    });

    it("moves it on with a note, leaving the next step as it was unless it is changed", async () => {
        const live = liveOpportunities();
        await open(live);
        await userEvent.click(screen.getByRole("button", { name: "Move to" }));
        await userEvent.click(await screen.findByRole("button", { name: "Meeting" }));
        const dialog = await screen.findByRole("dialog", { name: "Move to Meeting" });
        await userEvent.type(within(dialog).getByLabelText("What happened"), "Set for Tuesday");
        await userEvent.click(within(dialog).getByRole("button", { name: "Move it" }));
        await waitFor(() => expect(live.box.moved).toEqual([{ stage: "meeting", lostReason: null, note: "Set for Tuesday", nextStep: null }]));
    });

    it("asks why before it is lost, and sends no next step", async () => {
        const live = liveOpportunities();
        await open(live);
        await userEvent.click(screen.getByRole("button", { name: "Move to" }));
        await userEvent.click(await screen.findByRole("button", { name: "Lost" }));
        const dialog = await screen.findByRole("dialog", { name: "Mark it as lost" });
        expect(within(dialog).queryByLabelText("Next step")).toBeNull();
        await userEvent.click(within(dialog).getByRole("button", { name: "Mark as lost" }));
        expect(await within(dialog).findByText("Say why it was lost.")).toBeInTheDocument();
        await userEvent.click(within(dialog).getByRole("button", { name: "Why" }));
        await userEvent.click(await screen.findByRole("option", { name: "An architect was already appointed" }));
        await userEvent.click(within(dialog).getByRole("button", { name: "Mark as lost" }));
        await waitFor(() => expect(live.box.moved).toEqual([{ stage: "lost", lostReason: "architect_appointed", note: null, nextStep: null }]));
    });

    it("is won with a client made from its contact", async () => {
        const live = liveOpportunities();
        const created: Record<string, unknown>[] = [];
        const hala = { ...fixtures.client, id: 77, name: "Hala Nassar", displayName: "Hala Nassar" };
        renderApp("/leads/opportunities/1", boss, ...live.handlers,
            http.get("/api/clients", () => HttpResponse.json({ items: [], page: 1, pageSize: 20, total: 0, totalCount: 0 })),
            http.post("/api/clients/check", () => HttpResponse.json({ nameTaken: false, contactTakenBy: null })),
            http.post("/api/clients", async ({ request }) => { created.push((await request.json()) as Record<string, unknown>); return HttpResponse.json(hala, { status: 201 }); }),
            http.get("/api/clients/77", () => HttpResponse.json(hala)));
        await userEvent.click(await screen.findByRole("button", { name: "Won" }));
        const dialog = await screen.findByRole("dialog", { name: "Mark it as won" });
        expect(within(dialog).getByRole("button", { name: "Mark as won" })).toBeDisabled();
        await userEvent.click(within(dialog).getByRole("button", { name: /Search clients/ }));
        await userEvent.click(await screen.findByRole("button", { name: "Add new client" }));

        const form = await screen.findByRole("dialog", { name: "Add client" });
        expect(within(form).getByLabelText("Full name")).toHaveValue("Hala Nassar");
        expect(within(form).getByLabelText("Organisation")).toHaveValue("Cedar School");
        expect(within(form).getByLabelText("Email address")).toHaveValue("hala@cedar.test");
        await userEvent.click(within(form).getByRole("button", { name: "Add client" }));
        await waitFor(() => expect(created).toHaveLength(1));
        expect(created[0]).toMatchObject({ name: "Hala Nassar", organisation: "Cedar School", countryCode: "LB", domainCode: "design" });
        await waitFor(() => expect(live.box.won).toEqual([77]));
    });

    it("doesn't repeat a private person's own name as their organisation", async () => {
        const live = liveOpportunities();
        live.box.one = opportunityOf(1, {}, { organisation: "Hala Nassar" });
        renderApp("/leads/opportunities/1", boss, ...live.handlers,
            http.get("/api/clients", () => HttpResponse.json({ items: [], page: 1, pageSize: 20, total: 0, totalCount: 0 })));
        await userEvent.click(await screen.findByRole("button", { name: "Won" }));
        const dialog = await screen.findByRole("dialog", { name: "Mark it as won" });
        await userEvent.click(within(dialog).getByRole("button", { name: /Search clients/ }));
        await userEvent.click(await screen.findByRole("button", { name: "Add new client" }));
        const form = await screen.findByRole("dialog", { name: "Add client" });
        expect(within(form).getByLabelText("Full name")).toHaveValue("Hala Nassar");
        expect(within(form).getByLabelText("Organisation")).toHaveValue("");
    });

    // the board is in no business of its own, and a client in the list once needed one around it
    it("is won with a client the company has already", async () => {
        const live = liveOpportunities();
        const hala = { ...fixtures.client, id: 77, name: "Hala Nassar", displayName: "Hala Nassar" };
        renderApp("/leads/opportunities/1", boss, ...live.handlers,
            http.get("/api/clients", () => HttpResponse.json({ items: [hala], page: 1, pageSize: 25, total: 1, totalCount: 1 })),
            http.get("/api/clients/77", () => HttpResponse.json(hala)));
        await userEvent.click(await screen.findByRole("button", { name: "Won" }));
        const dialog = await screen.findByRole("dialog", { name: "Mark it as won" });
        await userEvent.click(within(dialog).getByRole("button", { name: /Search clients/ }));
        await userEvent.click(await screen.findByRole("button", { name: /Hala Nassar/ }));
        await userEvent.click(within(dialog).getByRole("button", { name: "Mark as won" }));
        await waitFor(() => expect(live.box.won).toEqual([77]));
    });

    it("offers winning only to someone who can see the clients of a business", async () => {
        const live = liveOpportunities();
        await open(live, withPermissions(boss, { revoke: [P.CLIENT_VIEW] }));
        expect(screen.getByRole("button", { name: "Move to" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Won" })).toBeNull();
    });

    it("opens a lost one again, and offers it no next step until then", async () => {
        const live = liveOpportunities();
        live.box.one = opportunityOf(1, {}, { stage: "lost", lostReason: "no_reply", closedAt: "2026-12-12T09:00:00Z", nextStep: null, nextStepOn: null });
        await open(live);
        expect(screen.getByText("No reply")).toBeInTheDocument();
        expect(screen.queryByLabelText("Next step")).toBeNull();
        expect(screen.queryByRole("button", { name: "Save the next step" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Won" })).toBeNull();
        await userEvent.click(screen.getByRole("button", { name: "Open again" }));
        await userEvent.click(await screen.findByRole("button", { name: "Contacted" }));
        await userEvent.click(within(await screen.findByRole("dialog", { name: "Open again at Contacted" })).getByRole("button", { name: "Open it again" }));
        await waitFor(() => expect(live.box.moved).toMatchObject([{ stage: "contacted", lostReason: null }]));
    });

    it("changes the next step, and adds a note saying someone was in touch", async () => {
        const live = liveOpportunities();
        await open(live);
        const step = screen.getByLabelText("Next step");
        await userEvent.clear(step);
        await userEvent.type(step, "Send the portfolio");
        await userEvent.click(screen.getByRole("button", { name: "Save the next step" }));
        await waitFor(() => expect(live.box.updated).toEqual([{ details: null, ownerId: null, nextStep: { text: "Send the portfolio", on: "2027-01-05" } }]));

        await userEvent.type(screen.getByLabelText("A note"), "Spoke to the head");
        await userEvent.click(screen.getByRole("switch", { name: "Someone was in touch with them" }));
        await userEvent.click(screen.getByRole("button", { name: "Add the note" }));
        await waitFor(() => expect(live.box.notes).toEqual([{ text: "Spoke to the head", contactMade: true }]));
    });

    it("takes nobody's details before the company was in touch with them", async () => {
        const live = liveOpportunities();
        live.box.one = opportunityOf(1, { contact: null, canKeepContact: false }, { stage: "research" });
        await open(live);
        expect(screen.getByText(/move it to Contacted first/)).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Add" })).toBeNull();
        expect(screen.queryByRole("switch", { name: "Someone was in touch with them" })).toBeNull();
    });

    it("saves who to talk to, and takes them off when every box is emptied", async () => {
        const live = liveOpportunities();
        await open(live);
        const panel = screen.getByText("Who to talk to").closest(".panel") as HTMLElement;
        await userEvent.click(within(panel).getByRole("button", { name: "Edit" }));
        const dialog = await screen.findByRole("dialog", { name: "Who to talk to" });
        for (const label of ["Name", "Role", "Email", "Phone"]) await userEvent.clear(within(dialog).getByLabelText(label));
        await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
        await waitFor(() => expect(live.box.contacts).toEqual([{ name: null, role: null, email: null, phone: null }]));
    });

    it("says when a lost one's contact will be deleted, and nothing while it is open", async () => {
        const live = liveOpportunities();
        await open(live);
        expect(screen.queryByText("Kept until")).toBeNull();
        cleanup();

        live.box.one = opportunityOf(1, { contact: { name: "Hala Nassar", role: null, email: null, phone: null, deletedOn: "2027-12-30" } }, { stage: "lost" });
        await open(live);
        expect(screen.getByText("Then deleted, 12 months after it was lost").closest("dd")).toHaveTextContent("Dec 30, 2027");
    });

    it("deletes it only after asking, then goes back to the board", async () => {
        const live = liveOpportunities();
        await open(live);
        await userEvent.click(screen.getByRole("button", { name: "More" }));
        await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
        const dialog = await screen.findByRole("dialog", { name: "Delete this opportunity?" });
        expect(live.box.deleted).toHaveLength(0);
        await userEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
        await waitFor(() => expect(live.box.deleted).toEqual([1]));
        await waitFor(() => expect(window.location.pathname).toBe("/leads/opportunities"));
    });

    it("lets someone who may only look read all of it, and change nothing", async () => {
        const live = liveOpportunities();
        await open(live, reader);
        expect(screen.getByText("They want a proposal in January.")).toBeInTheDocument();
        expect(screen.getByText("Call the office")).toBeInTheDocument();
        for (const name of ["Won", "Move to", "Edit", "More", "Add the note"]) expect(screen.queryByRole("button", { name })).toBeNull();
        expect(screen.queryByLabelText("A note")).toBeNull();
    });

    it("says one that isn't there isn't found", async () => {
        renderApp("/leads/opportunities/9", boss, http.get(`${opportunitiesPath}/9`, () => HttpResponse.json({ type: "not_found", code: "not_found", message: "Not found." }, { status: 404 })));
        expect(await screen.findByRole("heading", { name: "Opportunity not found" })).toBeInTheDocument();
    });
});

describe("making an opportunity from a record", () => {
    it("makes one from a lead, filled in from what the search found", async () => {
        const board = liveOpportunities();
        const live = liveLeadSearch();
        renderApp("/leads/leads/1", boss, ...board.handlers, ...live.handlers);
        await userEvent.click(await screen.findByRole("button", { name: "Make an opportunity" }));
        const form = await screen.findByRole("dialog", { name: "Make an opportunity" });
        expect(within(form).getByLabelText(/Company or person/)).toHaveValue("Cedar School");
        // how it was found is the record's to say
        expect(within(form).getByLabelText("How it was found")).toHaveValue("Lead Search");
        const work = within(form).getByLabelText(/The work/);
        await userEvent.clear(work);
        await userEvent.type(work, "New campus");
        await userEvent.click(within(form).getByRole("button", { name: "Add" }));
        await waitFor(() => expect(board.box.created).toHaveLength(1));
        expect(board.box.created[0]).toMatchObject({ leadId: 1, websiteEnquiryId: null, socialLeadId: null, details: { name: "New campus", organisation: "Cedar School", source: null } });
        // and the button is then the way to it
        expect(await screen.findByRole("link", { name: "Open its opportunity" })).toHaveAttribute("href", "/leads/opportunities/1");
    });

    it("makes one from a website enquiry", async () => {
        const board = liveOpportunities();
        renderApp("/social/enquiries?enquiry=1", boss, ...board.handlers, ...liveEnquiries([enquiryRowOf(1)]).handlers);
        await userEvent.click(await screen.findByRole("button", { name: "Make an opportunity" }));
        const form = await screen.findByRole("dialog", { name: "Make an opportunity" });
        expect(within(form).getByLabelText(/Company or person/)).toHaveValue("Nadine Haddad");
        await userEvent.type(within(form).getByLabelText(/The work/), "Villa in Batroun");
        await userEvent.click(within(form).getByRole("button", { name: "Add" }));
        await waitFor(() => expect(board.box.created[0]).toMatchObject({ leadId: null, websiteEnquiryId: 1, socialLeadId: null, details: { source: null } }));
    });

    it("links an ad lead to the opportunity it already made", async () => {
        const board = liveOpportunities();
        board.box.made = opportunityRowOf(4);
        renderApp("/social/leads?lead=1", boss, ...board.handlers, ...liveLeads().handlers);
        expect(await screen.findByRole("link", { name: "Open its opportunity" })).toHaveAttribute("href", "/leads/opportunities/4");
        expect(screen.queryByRole("button", { name: "Make an opportunity" })).toBeNull();
    });

    it("isn't offered to someone who doesn't see the board, and asks the API nothing", async () => {
        const board = liveOpportunities();
        let asked = 0;
        renderApp("/leads/leads/1", withPermissions(personas.designAdmin, { grant: [P.LEAD_SEARCH_VIEW] }),
            http.get(opportunitiesPath, () => { asked++; return HttpResponse.json({ items: [], total: 0, page: 1, pageSize: 1 }); }), ...board.handlers, ...liveLeadSearch().handlers);
        expect(await screen.findByRole("heading", { name: "Cedar School" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Make an opportunity" })).toBeNull();
        expect(asked).toBe(0);
    });
});
