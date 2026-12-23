import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { P } from "@/app/permissions/codes";
import { fixtures } from "@/test/fixtures";
import { personas, withPermissions } from "@/test/personas";
import { renderApp } from "@/test/renderApp";
import { arrivedBy } from "./enquiriesApi";
import { enquiryOf, enquiryRowOf, liveEnquiries } from "./enquiriesTestKit";

const boss = personas.superAdmin;
const maya = personas.socialAdmin;

describe("where an enquiry arrived from", () => {
    it("names the platform and campaign only for a tagged link, and never calls the rest not social", () => {
        expect(arrivedBy({ platform: "instagram", paid: false, campaignName: "Villa Beirut opening", source: "instagram" })).toBe("Instagram · Villa Beirut opening");
        expect(arrivedBy({ platform: "facebook", paid: true, campaignName: null, source: "facebook" })).toBe("Facebook ad · bio link");
        expect(arrivedBy({ platform: null, paid: false, campaignName: null, source: "newsletter" })).toBe("A link tagged “newsletter”");
        expect(arrivedBy({ platform: null, paid: false, campaignName: null, source: null })).toBe("Not known");
    });
});

describe("the Enquiries page", () => {
    it("lists the enquiries with how many are new and the link each arrived by, and asks for the status and words chosen", async () => {
        const live = liveEnquiries();
        renderApp("/social/enquiries", maya, ...live.handlers);
        expect(await screen.findByRole("heading", { name: "Enquiries" })).toBeInTheDocument();
        expect(await screen.findByText(/1 new enquiry\./)).toBeInTheDocument();
        await waitFor(() => expect(live.box.asked[0]).toEqual({ page: "1", pageSize: "30" }));

        const rows = screen.getAllByRole("row").slice(1);
        expect(rows).toHaveLength(2);
        expect(rows[0]).toHaveTextContent("Nadine Haddad");
        expect(rows[0]).toHaveTextContent("We'd like a villa in Batroun.");
        expect(rows[0]).toHaveTextContent("Instagram · Villa Beirut opening");
        expect(rows[0]).toHaveTextContent("New");
        expect(rows[1]).toHaveTextContent("Not known");
        expect(rows[1]).toHaveTextContent("Contacted");
        expect(within(rows[1]).getByLabelText("Has a note")).toBeInTheDocument();

        await userEvent.click(screen.getByRole("button", { name: /^Contacted/ }));
        await waitFor(() => expect(live.box.asked.at(-1)).toMatchObject({ status: "contacted", page: "1" }));
        await userEvent.type(screen.getByRole("textbox", { name: "Search the enquiries" }), "nadine");
        await waitFor(() => expect(live.box.asked.at(-1)).toMatchObject({ status: "contacted", search: "nadine" }));
    });

    it("opens an enquiry with its whole message, its campaign and the day it is deleted, and marks it contacted with a note", async () => {
        const live = liveEnquiries();
        renderApp("/social/enquiries", maya, ...live.handlers);
        await userEvent.click(await screen.findByRole("row", { name: /Nadine Haddad/ }));
        const dialog = await screen.findByRole("dialog", { name: /Nadine Haddad/ });
        expect(within(dialog).getByText("We'd like a villa in Batroun, on a slope above the sea.")).toBeInTheDocument();
        expect(within(dialog).getByRole("link", { name: "nadine@mail.test" })).toHaveAttribute("href", "mailto:nadine@mail.test");
        expect(within(dialog).getByRole("link", { name: "Open the campaign" })).toHaveAttribute("href", "/social/campaigns/3");
        expect(within(dialog).getByText(/These details are deleted on Dec 9, 2027 unless the enquiry becomes a client first\./)).toBeInTheDocument();
        // social media's staff make no clients, so they are offered none
        expect(within(dialog).queryByRole("button", { name: /Make/ })).toBeNull();

        await userEvent.click(within(dialog).getByRole("button", { name: "Status" }));
        // becoming a client is Make a client's to set, never picked by hand
        expect(screen.queryByRole("option", { name: "Became a client" })).toBeNull();
        await userEvent.click(await screen.findByRole("option", { name: "Contacted" }));
        await userEvent.type(within(dialog).getByLabelText("Note"), "Called her, wants a visit");
        await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
        await waitFor(() => expect(live.box.patches).toEqual([{ status: "contacted", note: "Called her, wants a visit", clientId: null }]));
    });

    it("says an untraced enquiry may still have come from social media", async () => {
        const live = liveEnquiries();
        live.box.enquiry = enquiryOf(2, { platform: null, source: null, campaignId: null, campaignName: null });
        renderApp("/social/enquiries", maya, ...live.handlers);
        await userEvent.click(await screen.findByRole("row", { name: /Visitor 2/ }));
        const dialog = await screen.findByRole("dialog", { name: /Nadine Haddad/ });
        expect(within(dialog).getByText(/This one may still have come from social media\./)).toBeInTheDocument();
        expect(within(dialog).queryByRole("link", { name: "Open the campaign" })).toBeNull();
    });

    it("makes a client with the usual client form, filled in from the enquiry and its platform, then links the enquiry to it", async () => {
        const live = liveEnquiries();
        const created: Record<string, unknown>[] = [];
        renderApp("/social/enquiries", boss, ...live.handlers,
            http.post("/api/clients/check", () => HttpResponse.json({ nameTaken: false, contactTakenBy: null })),
            http.post("/api/clients", async ({ request }) => { created.push((await request.json()) as Record<string, unknown>); return HttpResponse.json({ ...fixtures.client, id: 77, name: "Nadine Haddad", displayName: "Nadine Haddad" }, { status: 201 }); }),
            http.get("/api/clients/77", () => HttpResponse.json({ ...fixtures.client, id: 77, name: "Nadine Haddad", displayName: "Nadine Haddad" })));
        await userEvent.click(await screen.findByRole("row", { name: /Nadine Haddad/ }));
        const enquiry = await screen.findByRole("dialog", { name: /Nadine Haddad/ });
        await userEvent.click(within(enquiry).getByRole("button", { name: "Make a Design client" }));

        const form = await screen.findByRole("dialog", { name: "Add client" });
        expect(within(form).getByLabelText("Full name")).toHaveValue("Nadine Haddad");
        expect(within(form).getByLabelText("Email address")).toHaveValue("nadine@mail.test");
        expect(within(form).getByLabelText("How they found us")).toHaveTextContent("Instagram");
        await userEvent.click(within(form).getByRole("button", { name: "Add client" }));

        await waitFor(() => expect(created).toHaveLength(1));
        expect(created[0]).toMatchObject({ name: "Nadine Haddad", domainCode: "design", source: "instagram" });
        await waitFor(() => expect(live.box.patches).toEqual([{ status: "became_client", note: null, clientId: 77 }]));
        expect(await within(enquiry).findByRole("link", { name: "Nadine Haddad" })).toHaveAttribute("href", "/design/clients/77");
        // linked to a client, it is no longer deleted
        expect(within(enquiry).queryByText(/These details are deleted/)).toBeNull();
    });

    it("opens the enquiry named in the address (Proton's link)", async () => {
        const live = liveEnquiries([enquiryRowOf(1)]);
        renderApp("/social/enquiries?enquiry=1", maya, ...live.handlers);
        expect(await screen.findByRole("dialog")).toBeInTheDocument();
    });

    it("isn't opened for someone in the area who wasn't given enquiries", async () => {
        const live = liveEnquiries([enquiryRowOf(1)]);
        renderApp("/social/enquiries", withPermissions(maya, { revoke: [P.SOCIAL_ENQUIRIES_VIEW] }), ...live.handlers);
        expect(await screen.findByText("You don't have access to this page")).toBeInTheDocument();
        expect(live.box.asked).toHaveLength(0);
    });
});
