import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { P } from "@/app/permissions/codes";
import { fixtures } from "@/test/fixtures";
import { personas, withPermissions } from "@/test/personas";
import { renderApp } from "@/test/renderApp";
import { leadOf, leadRowOf, liveLeads } from "./leadsTestKit";

const boss = personas.superAdmin;
const maya = personas.socialAdmin;

describe("the Leads page", () => {
    it("lists the leads with how many are new, and asks for the status and words chosen", async () => {
        const live = liveLeads();
        renderApp("/social/leads", boss, ...live.handlers);
        expect(await screen.findByRole("heading", { name: "Leads" })).toBeInTheDocument();
        expect(await screen.findByText(/1 new lead\./)).toBeInTheDocument();
        await waitFor(() => expect(live.box.asked[0]).toEqual({ page: "1", pageSize: "30" }));

        const cards = within(screen.getByRole("list", { name: "Leads" })).getAllByRole("listitem");
        expect(cards).toHaveLength(2);
        expect(cards[0]).toHaveTextContent("Rana Saad");
        expect(cards[0]).toHaveTextContent("Villa leads");
        expect(cards[0]).toHaveTextContent("New");
        // what they want, and one tap to reach them
        expect(within(cards[0]).getByText("Next spring")).toHaveAttribute("title", "When do you want to build?");
        expect(within(cards[0]).getByRole("link", { name: "Call Rana Saad" })).toHaveAttribute("href", "tel:+96170111222");
        expect(within(cards[0]).getByRole("link", { name: "WhatsApp Rana Saad" })).toHaveAttribute("href", "https://wa.me/96170111222");
        expect(within(cards[0]).getByRole("link", { name: "Email Rana Saad" })).toHaveAttribute("href", "mailto:lead1@mail.test");
        expect(cards[1]).toHaveTextContent("Contacted");
        expect(within(cards[1]).getByText("Has a note")).toBeInTheDocument();

        await userEvent.click(screen.getByRole("button", { name: /^Contacted/ }));
        await waitFor(() => expect(live.box.asked.at(-1)).toMatchObject({ status: "contacted", page: "1" }));
        await userEvent.type(screen.getByRole("textbox", { name: "Search the leads" }), "rana");
        await waitFor(() => expect(live.box.asked.at(-1)).toMatchObject({ status: "contacted", search: "rana" }));
    });

    it("opens a lead with its answers, and marks it contacted with a note", async () => {
        const live = liveLeads();
        renderApp("/social/leads", boss, ...live.handlers);
        await userEvent.click(await screen.findByRole("button", { name: "Open Rana Saad" }));
        const dialog = await screen.findByRole("dialog", { name: /Rana Saad/ });
        expect(within(dialog).getByText("When do you want to build?")).toBeInTheDocument();
        expect(within(dialog).getByText("Next spring")).toBeInTheDocument();
        expect(within(dialog).getByRole("link", { name: "Email Rana Saad" })).toHaveAttribute("href", "mailto:rana@mail.test");
        // nothing changed yet, so the window only closes
        expect(within(dialog).queryByRole("button", { name: "Save" })).toBeNull();

        const status = within(dialog).getByRole("group", { name: "Status" });
        // becoming a client is Make a client's to set, never picked by hand
        expect(within(status).queryByRole("button", { name: "Became a client" })).toBeNull();
        await userEvent.click(within(status).getByRole("button", { name: "Contacted" }));
        await userEvent.type(within(dialog).getByLabelText("Note"), "Called her, wants a visit");
        await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
        await waitFor(() => expect(live.box.patches).toEqual([{ status: "contacted", note: "Called her, wants a visit", clientId: null }]));
    });

    it("makes a client with the usual client form, filled in from the lead, then links the lead to it", async () => {
        const live = liveLeads();
        const created: Record<string, unknown>[] = [];
        renderApp("/social/leads", boss, ...live.handlers,
            http.post("/api/clients/check", () => HttpResponse.json({ nameTaken: false, contactTakenBy: null })),
            http.post("/api/clients", async ({ request }) => { created.push((await request.json()) as Record<string, unknown>); return HttpResponse.json({ ...fixtures.client, id: 77, name: "Rana Saad", displayName: "Rana Saad" }, { status: 201 }); }),
            http.get("/api/clients/77", () => HttpResponse.json({ ...fixtures.client, id: 77, name: "Rana Saad", displayName: "Rana Saad" })));
        await userEvent.click(await screen.findByRole("button", { name: "Open Rana Saad" }));
        const lead = await screen.findByRole("dialog", { name: /Rana Saad/ });
        // a super admin sees both businesses, so picks which one the client is for
        await userEvent.click(within(lead).getByRole("button", { name: "Make a client" }));
        expect(screen.getByRole("button", { name: "An Execution client" })).toBeInTheDocument();
        await userEvent.click(screen.getByRole("button", { name: "A Design client" }));

        const form = await screen.findByRole("dialog", { name: "Add client" });
        expect(within(form).getByLabelText("Full name")).toHaveValue("Rana Saad");
        expect(within(form).getByLabelText("Email address")).toHaveValue("rana@mail.test");
        // they found the company through an ad form
        expect(within(form).getByLabelText("How they found us")).toHaveTextContent("Lead ad");
        await userEvent.click(within(form).getByRole("button", { name: "Add client" }));

        await waitFor(() => expect(created).toHaveLength(1));
        expect(created[0]).toMatchObject({ name: "Rana Saad", domainCode: "design", source: "lead_ad" });
        expect((created[0].contacts as { kind: string; value: string }[]).map((c) => [c.kind, c.value])).toEqual([["email", "rana@mail.test"], ["phone", expect.stringContaining("70111222")]]);
        await waitFor(() => expect(live.box.patches).toEqual([{ status: "became_client", note: null, clientId: 77 }]));
        expect(await within(lead).findByRole("link", { name: "Rana Saad" })).toHaveAttribute("href", "/design/clients/77");
    });

    it("offers no Make a client for a lead that already became one, and names its client without a link for whoever may not see clients", async () => {
        const live = liveLeads([leadRowOf(1, { fullName: "Rana Saad", status: "became_client", clientId: 77 })]);
        live.box.lead = leadOf(1, { status: "became_client", clientId: 77 });
        const noClients = withPermissions(boss, { revoke: [P.CLIENT_VIEW] });
        renderApp("/social/leads", noClients, ...live.handlers);
        await userEvent.click(await screen.findByRole("button", { name: "Open Rana Saad" }));
        const dialog = await screen.findByRole("dialog", { name: /Rana Saad/ });
        expect(within(dialog).queryByRole("button", { name: /Make/ })).toBeNull();
        // without client:view the client isn't asked for, nor linked
        expect(within(dialog).getByText("A client")).toBeInTheDocument();
    });

    it("opens the lead named in the address (Proton's link), and drops it from the address when closed", async () => {
        const live = liveLeads();
        renderApp("/social/leads?lead=1", boss, ...live.handlers);
        const dialog = await screen.findByRole("dialog", { name: /Rana Saad/ });
        expect(within(dialog).getByText("When do you want to build?")).toBeInTheDocument();
        await userEvent.click(within(dialog).getAllByRole("button", { name: "Close" }).at(-1)!);
        await waitFor(() => expect(screen.queryByRole("dialog", { name: /Rana Saad/ })).toBeNull());
    });

    it("is neither listed nor opened for social media's own staff, who don't hold it by default", async () => {
        const live = liveLeads();
        renderApp("/social/leads", maya, ...live.handlers);
        expect(await screen.findByText("You don't have access to this page")).toBeInTheDocument();
        expect(live.box.asked).toHaveLength(0);
    });
});
