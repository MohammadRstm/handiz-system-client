import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Schemas } from "@/api/types";
import { P } from "@/app/permissions/codes";
import { fixtures, projectHandlers } from "@/test/fixtures";
import { companyHandlers } from "@/test/fixtures/company";
import { overviewHandlers } from "@/test/fixtures/overview";
import { settings } from "@/test/fixtures/settings";
import { personas, withPermissions } from "@/test/personas";
import { renderApp } from "@/test/renderApp";

type Row = Schemas["EmployeeSummaryResponse"];

const rana = personas.superAdmin;
const nadia = personas.designAdmin;
const sarah: Row = { ...settings.superAdmins[0], id: 4, firstName: "Sarah", lastName: "Haddad", email: "sarah@id-indetails.test", role: "employee", domain: "design", status: "active" };
const omar: Row = { ...settings.superAdmins[0], id: 6, firstName: "Omar", lastName: "Fares", email: "omar@id-indetails.test", role: "admin", domain: "execution", status: "active" };
const people = http.get("/api/employees", () => HttpResponse.json({ items: [sarah, omar], page: 1, pageSize: 100, totalCount: 2 }));

/** A general meeting: no project, with its people. */
const general: Schemas["MeetingResponse"] = {
    ...fixtures.meetings[12], id: 90, project: null, domain: null, topic: "Partners' review",
    attendees: [{ id: 4, name: "Sarah Haddad" }],
};

// Wednesday 30 September 2026, 9 AM in Beirut
beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-30T06:00:00Z"));
    localStorage.clear();
});
afterEach(() => vi.useRealTimers());

describe("General meetings", () => {
    it("are set by a super admin from the company overview, for the whole company by default", async () => {
        const sent: unknown[] = [];
        renderApp("/company/overview?tab=meetings", rana,
            people,
            http.get("/api/meetings", () => HttpResponse.json([...fixtures.meetings, general])),
            http.post("/api/meetings", async ({ request }) => { sent.push(await request.json()); return HttpResponse.json(general, { status: 201 }); }),
            ...companyHandlers, ...projectHandlers);
        expect(await screen.findByRole("tab", { name: "Meetings", selected: true })).toBeInTheDocument();
        // a general meeting shows its people, not a project
        const row = (await screen.findByText("Partners' review")).closest(".mtg-row") as HTMLElement;
        expect(within(row).getByText("General meeting")).toBeInTheDocument();
        expect(within(row).getByText("Sarah Haddad")).toBeInTheDocument();

        await userEvent.click(screen.getAllByRole("button", { name: /new meeting/i })[0]);
        const dialog = await screen.findByRole("dialog", { name: "New meeting" });
        expect(within(dialog).getByLabelText("About")).toHaveTextContent("General meeting");
        expect(within(dialog).getByLabelText("For")).toHaveTextContent("The whole company");
        await userEvent.type(within(dialog).getByLabelText("Topic"), "Partners' review");
        await userEvent.click(within(dialog).getByRole("button", { name: "Schedule meeting" }));
        expect(within(dialog).getByText("Choose who the meeting is with.")).toBeInTheDocument();

        await userEvent.click(within(dialog).getByLabelText("Attendees"));
        await userEvent.click(screen.getByRole("button", { name: /Sarah Haddad/ }));
        await userEvent.click(within(dialog).getByRole("button", { name: "Schedule meeting" }));
        await waitFor(() => expect(sent).toEqual([expect.objectContaining({ topic: "Partners' review", domain: null, attendeeIds: [4] })]));
    });

    it("show who is on time off that day, and don't let them be picked", async () => {
        const asked: URLSearchParams[] = [];
        const sent: unknown[] = [];
        renderApp("/company/overview?tab=meetings", rana,
            people,
            http.get("/api/time-off/away", ({ request }) => {
                asked.push(new URL(request.url).searchParams);
                return HttpResponse.json([{ userId: 4, firstDay: "2026-09-29", lastDay: "2026-10-02" }]);
            }),
            http.get("/api/meetings", () => HttpResponse.json(fixtures.meetings)),
            http.post("/api/meetings", async ({ request }) => { sent.push(await request.json()); return HttpResponse.json(general, { status: 201 }); }),
            ...companyHandlers, ...projectHandlers);
        await userEvent.click((await screen.findAllByRole("button", { name: /new meeting/i }))[0]);
        const dialog = await screen.findByRole("dialog", { name: "New meeting" });
        await userEvent.click(within(dialog).getByLabelText("Attendees"));
        const away = await screen.findByRole("button", { name: /Sarah Haddad/ });
        await waitFor(() => expect(away).toBeDisabled());
        expect(away).toHaveAttribute("title", "On time off that day");
        expect(within(away).getByText("Off")).toBeInTheDocument();
        expect(asked.some((q) => q.get("from") === "2026-09-30" && q.get("to") === "2026-09-30")).toBe(true);

        // someone who is in, is not blocked
        expect(screen.getByRole("button", { name: /Omar Fares/ })).toBeEnabled();
        await userEvent.click(away);
        await userEvent.click(screen.getByRole("button", { name: /Omar Fares/ }));
        await userEvent.click(within(dialog).getByRole("button", { name: "Schedule meeting" }));
        await waitFor(() => expect(sent).toEqual([expect.objectContaining({ attendeeIds: [6] })]));
    });

    it("show the API's refusal when someone on time off was added anyway", async () => {
        renderApp("/company/overview?tab=meetings", rana,
            people,
            http.get("/api/meetings", () => HttpResponse.json(fixtures.meetings)),
            http.post("/api/meetings", () => HttpResponse.json({ type: "unprocessable", code: "meeting_attendee_off", message: "Sarah Haddad is on time off that day." }, { status: 422 })),
            ...companyHandlers, ...projectHandlers);
        await userEvent.click((await screen.findAllByRole("button", { name: /new meeting/i }))[0]);
        const dialog = await screen.findByRole("dialog", { name: "New meeting" });
        await userEvent.click(within(dialog).getByLabelText("Attendees"));
        await userEvent.click(await screen.findByRole("button", { name: /Sarah Haddad/ }));
        await userEvent.click(within(dialog).getByRole("button", { name: "Schedule meeting" }));
        expect(await within(dialog).findByText("Sarah Haddad is on time off that day.")).toBeInTheDocument();
    });

    it("are a tab of a domain admin's overview", async () => {
        renderApp("/design/overview", nadia, ...overviewHandlers, ...companyHandlers, ...projectHandlers);
        expect(await screen.findByRole("tab", { name: "Meetings" })).toBeInTheDocument();
    });

    it("aren't a tab of a domain's overview for a super admin, who has them on the company overview", async () => {
        renderApp("/design/overview", rana, ...overviewHandlers, ...companyHandlers, ...projectHandlers);
        expect(await screen.findByRole("heading", { name: /Good morning/ })).toBeInTheDocument();
        expect(screen.queryByRole("tab", { name: "Meetings" })).not.toBeInTheDocument();
    });

    it("can be about an active project instead, inviting people who see it", async () => {
        const [active, other] = fixtures.projects.items;
        const held = { ...other, title: "Paused villa", status: "hold" as const };
        const sent: { path: string; body: unknown }[] = [];
        renderApp("/design/overview?tab=meetings", nadia,
            people,
            http.get("/api/projects/:id/meetings/invitees", () => HttpResponse.json([{ id: 4, name: "Sarah Haddad", photoFileId: null, team: "Interiors" }])),
            http.get("/api/projects", () => HttpResponse.json({ ...fixtures.projects, items: [active, held], totalCount: 2 })),
            http.post("/api/projects/:id/meetings", async ({ request }) => {
                sent.push({ path: new URL(request.url).pathname, body: await request.json() });
                return HttpResponse.json(fixtures.meetings[0], { status: 201 });
            }),
            ...overviewHandlers, ...companyHandlers, ...projectHandlers);
        await userEvent.click((await screen.findAllByRole("button", { name: /new meeting/i }))[0]);
        const dialog = await screen.findByRole("dialog", { name: "New meeting" });
        // an admin's general meeting belongs to their own business
        expect(within(dialog).queryByLabelText("For")).not.toBeInTheDocument();

        await userEvent.click(within(dialog).getByLabelText("About"));
        expect(screen.queryByRole("option", { name: /Paused villa/ })).not.toBeInTheDocument();
        // each project with its code first
        await userEvent.click(screen.getByRole("option", { name: `${active.code} · ${active.title}` }));
        // everyone on the project sees it: inviting people is optional, and only those who see the project are offered
        expect(within(dialog).queryByLabelText("Attendees")).not.toBeInTheDocument();
        await userEvent.click(within(dialog).getByLabelText("Invite people"));
        await userEvent.click(await screen.findByRole("button", { name: /Sarah Haddad/ }));
        await userEvent.click(within(dialog).getByRole("button", { name: "Schedule meeting" }));
        await waitFor(() => expect(sent).toEqual([{ path: `/api/projects/${active.id}/meetings`, body: expect.objectContaining({ attendeeIds: [4] }) }]));
    });

    it("are changed from their menu, keeping their people unless they are changed", async () => {
        const meeting = { ...fixtures.meetings[12], topic: "Client presentation", attendees: [{ id: 4, name: "Sarah Haddad" }] };
        const sent: { path: string; body: unknown }[] = [];
        renderApp("/design/overview?tab=meetings", nadia,
            people,
            http.get("/api/meetings", () => HttpResponse.json([meeting])),
            http.get("/api/projects/:id/meetings/invitees", () => HttpResponse.json([{ id: 4, name: "Sarah Haddad", photoFileId: null, team: null }])),
            http.put("/api/meetings/:id", async ({ request }) => {
                sent.push({ path: new URL(request.url).pathname, body: await request.json() });
                return HttpResponse.json(meeting);
            }),
            ...overviewHandlers, ...companyHandlers, ...projectHandlers);
        // a project meeting's row names who it invites
        const row = (await screen.findByText("Client presentation")).closest(".mtg-row") as HTMLElement;
        expect(within(row).getByText(/Invited:/)).toBeInTheDocument();

        await userEvent.click(within(row).getByRole("button", { name: "Meeting actions" }));
        await userEvent.click(screen.getByRole("button", { name: "Edit" }));
        const dialog = await screen.findByRole("dialog", { name: "Edit meeting" });
        // what it is about stays; its words, time and people can change
        expect(within(dialog).queryByLabelText("About")).not.toBeInTheDocument();
        expect(within(dialog).getByLabelText("Topic")).toHaveValue("Client presentation");
        await waitFor(() => expect(within(dialog).getByLabelText("Invite people")).toHaveTextContent("Sarah Haddad"));
        await userEvent.clear(within(dialog).getByLabelText("Topic"));
        await userEvent.type(within(dialog).getByLabelText("Topic"), "Final presentation");
        await userEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));
        await waitFor(() => expect(sent).toEqual([{
            path: `/api/meetings/${meeting.id}`,
            body: expect.objectContaining({ topic: "Final presentation", attendeeIds: [4], startsAt: meeting.startsAt.replace("Z", ".000Z") }),
        }]));
    });
});

describe("Meeting notes", () => {
    it("keep what a meeting agreed: written in place by whoever may, read by everyone who sees it", async () => {
        const mine = { ...fixtures.meetings[12], id: 81, topic: "Client presentation", canWriteNotes: true };
        const theirs = {
            ...fixtures.meetings[12], id: 82, topic: "Facade review", canWriteNotes: false,
            notes: "Option B for the facade, pending the client's yes.", notesUpdatedAt: "2026-09-29T15:00:00Z", notesUpdatedBy: { id: 4, name: "Sarah Haddad" },
        };
        let meetings = [mine, theirs];
        const sent: { path: string; body: unknown }[] = [];
        renderApp("/design/overview?tab=meetings", nadia,
            people,
            http.get("/api/meetings", () => HttpResponse.json(meetings)),
            http.put("/api/meetings/:id/notes", async ({ request }) => {
                const body = await request.json() as { notes: string | null };
                sent.push({ path: new URL(request.url).pathname, body });
                const saved = { ...mine, notes: body.notes, notesUpdatedAt: "2026-09-30T06:00:00Z", notesUpdatedBy: { id: nadia.id, name: "Nadia Karam" } };
                meetings = [saved, theirs];
                return HttpResponse.json(saved);
            }),
            ...overviewHandlers, ...companyHandlers, ...projectHandlers);

        // someone else's notes are read, not changed
        const read = (await screen.findByText("Facade review")).closest(".mtg-row") as HTMLElement;
        expect(within(read).getByText("Option B for the facade, pending the client's yes.")).toBeInTheDocument();
        expect(within(read).getByText(/Notes by/)).toHaveTextContent("Sarah Haddad");
        expect(within(read).queryByRole("button", { name: /notes/ })).not.toBeInTheDocument();

        const row = screen.getByText("Client presentation").closest(".mtg-row") as HTMLElement;
        await userEvent.click(within(row).getByRole("button", { name: "Add notes" }));
        await userEvent.type(within(row).getByLabelText("Meeting notes"), "  Agreed the kitchen layout.  ");
        await userEvent.click(within(row).getByRole("button", { name: "Save notes" }));
        await waitFor(() => expect(sent).toEqual([{ path: "/api/meetings/81/notes", body: { notes: "Agreed the kitchen layout." } }]));
        expect(await within(row).findByText("Agreed the kitchen layout.")).toBeInTheDocument();
        expect(within(row).getByRole("button", { name: "Edit notes" })).toBeInTheDocument();
    });
});

describe("The calendar", () => {
    /** Monday 5 October, 10 AM in Beirut, with someone invited. */
    const invited: Schemas["MeetingResponse"] = {
        ...fixtures.meetings[12], id: 77, startsAt: "2026-10-05T07:00:00Z", endsAt: "2026-10-05T08:00:00Z", topic: "Lighting review",
        description: "Bring the fixture samples.", attendees: [{ id: 4, name: "Sarah Haddad" }],
    };

    it("shows an employee the month's meetings day by day, and a meeting's details", async () => {
        const asked: URLSearchParams[] = [];
        renderApp("/design/calendar", personas.designEmployee,
            http.get("/api/meetings", ({ request }) => {
                asked.push(new URL(request.url).searchParams);
                return HttpResponse.json([...fixtures.meetings, invited]);
            }),
            ...projectHandlers);
        expect(await screen.findByRole("heading", { name: "Calendar" })).toBeInTheDocument();
        expect(screen.getByText("September 2026")).toBeInTheDocument();
        // only the days on the grid are asked for, in the employee's business
        await waitFor(() => expect(asked.some((q) => q.get("domain") === "design" && q.get("from")! <= "2026-09-01" && q.get("to")! >= "2026-09-30")).toBe(true));

        // six progress meetings on the 26th: three show, the rest are a click away
        const busy = await screen.findByRole("group", { name: "Saturday, September 26, 2026" });
        expect(within(busy).getAllByRole("button", { name: /Progress meeting/ })).toHaveLength(3);
        await userEvent.click(within(busy).getByRole("button", { name: "+3 more" }));
        const day = await screen.findByRole("dialog", { name: "Saturday, September 26, 2026" });
        expect(within(day).getAllByRole("button", { name: /Progress meeting/ })).toHaveLength(6);
        await userEvent.click(within(day).getByRole("button", { name: "Close" }));
        expect(within(screen.getByRole("group", { name: "Wednesday, September 30, 2026" })).getByText("Today")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Today" })).toBeDisabled();

        await userEvent.click(screen.getByRole("button", { name: "Next month" }));
        expect(await screen.findByText("October 2026")).toBeInTheDocument();
        const monday = await screen.findByRole("group", { name: "Monday, October 5, 2026" });
        await userEvent.click(within(monday).getByRole("button", { name: /Lighting review/ }));
        const details = await screen.findByRole("dialog", { name: "Lighting review" });
        expect(within(details).getByText("Haddad Holdings HQ fit-out")).toBeInTheDocument();
        expect(within(details).getByText("Sarah Haddad")).toBeInTheDocument();
        expect(within(details).getByText("Bring the fixture samples.")).toBeInTheDocument();
        await userEvent.click(within(details).getAllByRole("button", { name: "Close" }).at(-1)!);

        await userEvent.click(screen.getByRole("button", { name: "Today" }));
        expect(await screen.findByText("September 2026")).toBeInTheDocument();
    });

    describe("with Proton", () => {
        type Commitment = Schemas["ProtonCommitmentResponse"];
        type Change = Schemas["ProtonCalendarChangeResponse"];
        const fitOut = { type: "project" as const, id: 1, name: "Haddad Holdings HQ fit-out", domain: "design", parentId: null };
        const commitment = (fields: Partial<Commitment> & Pick<Commitment, "id" | "kind" | "text" | "dueAt">): Commitment => ({
            overdue: false, status: "open", createdAt: "2026-09-20T07:00:00Z", project: null, client: null, person: null, ...fields,
        });
        // Thursday 1 October, 10 AM in Beirut: still to come
        const reminder = commitment({ id: 11, kind: "reminder", text: "Call the plasterer", dueAt: "2026-10-01T07:00:00Z" });
        // Tuesday 29 September at noon: past its time and still open
        const promise = commitment({ id: 12, kind: "promise", text: "Send the lighting plan", dueAt: "2026-09-29T09:00:00Z", overdue: true, project: fitOut });
        const dropped = commitment({ id: 13, kind: "waiting_on", text: "The client's tile choice", dueAt: "2026-09-28T08:00:00Z", status: "dropped" });
        const hold: Change = {
            id: "6f1c2b9e-0d4a-4c1e-9a77-2f5b8c3d1e01", tool: "change_project_status", title: "Put Haddad Holdings HQ fit-out on hold",
            changes: [{ label: "Status", before: "Active", after: "On hold" }], runAt: "2026-10-02T05:00:00Z", status: "scheduled", message: null,
        };
        const missed: Change = {
            id: "6f1c2b9e-0d4a-4c1e-9a77-2f5b8c3d1e02", tool: "change_project_status", title: "Complete Villa Mansour",
            changes: [{ label: "Status", before: "Active", after: "Completed" }], runAt: "2026-09-25T06:00:00Z", status: "failed",
            message: "The project has unpaid invoices.",
        };
        const followUps = (asked: URLSearchParams[] = []) =>
            http.get("/api/proton/follow-ups/calendar", ({ request }) => {
                asked.push(new URL(request.url).searchParams);
                return HttpResponse.json({ commitments: [reminder, promise, dropped], scheduled: [hold, missed] });
            });

        it("puts the person's follow-ups on their days among the meetings, greyed once over, and closes or cancels one", async () => {
            const asked: URLSearchParams[] = [];
            const closed: unknown[] = [];
            const cancelled: string[] = [];
            renderApp("/design/calendar", personas.designEmployee,
                http.get("/api/meetings", () => HttpResponse.json([invited])),
                followUps(asked),
                http.post("/api/proton/commitments/:id/close", async ({ params, request }) => {
                    closed.push({ id: Number(params.id), ...(await request.json() as object) });
                    return HttpResponse.json({ ...reminder, status: "done" });
                }),
                http.post("/api/proton/scheduled/:id/cancel", ({ params }) => {
                    cancelled.push(String(params.id));
                    return HttpResponse.json({ cancelled: true });
                }),
                ...projectHandlers);
            expect(await screen.findByText("The meetings you can see in Design and what Proton keeps track of for you, a month at a time")).toBeInTheDocument();
            expect(await screen.findByText("0 meetings and 3 follow-ups in September")).toBeInTheDocument();
            // the same days as the meetings: the whole grid
            expect(asked.some((q) => q.get("from") === "2026-08-31" && q.get("to") === "2026-10-04")).toBe(true);

            const late = within(screen.getByRole("group", { name: "Tuesday, September 29, 2026" })).getByRole("button", { name: /Send the lighting plan.*Open, past its time/ });
            expect(late).toHaveClass("late");
            expect(late).not.toHaveClass("closed");
            expect(within(screen.getByRole("group", { name: "Monday, September 28, 2026" })).getByRole("button", { name: /The client's tile choice.*Dropped/ })).toHaveClass("closed");

            // one that is over only shows what became of it
            await userEvent.click(within(screen.getByRole("group", { name: "Friday, September 25, 2026" })).getByRole("button", { name: /Complete Villa Mansour/ }));
            let details = await screen.findByRole("dialog", { name: "Complete Villa Mansour" });
            expect(within(details).getByText("Not done")).toBeInTheDocument();
            expect(within(details).getByText("The project has unpaid invoices.")).toBeInTheDocument();
            expect(within(details).queryByRole("button", { name: "Cancel the change" })).not.toBeInTheDocument();
            await userEvent.click(within(details).getAllByRole("button", { name: "Close" }).at(-1)!);

            // an open one is marked done from its details
            await userEvent.click(within(screen.getByRole("group", { name: "Thursday, October 1, 2026" })).getByRole("button", { name: /Call the plasterer/ }));
            details = await screen.findByRole("dialog", { name: "Reminder" });
            expect(within(details).getByText("Open")).toBeInTheDocument();
            await userEvent.click(within(details).getByRole("button", { name: "Mark done" }));
            await waitFor(() => expect(closed).toEqual([{ id: 11, done: true }]));
            expect(await screen.findByText("Marked done")).toBeInTheDocument();
            await waitFor(() => expect(screen.queryByRole("dialog", { name: "Reminder" })).not.toBeInTheDocument());

            // a change waiting for its time can be cancelled
            await userEvent.click(within(screen.getByRole("group", { name: "Friday, October 2, 2026" })).getByRole("button", { name: /Put Haddad Holdings HQ fit-out on hold/ }));
            details = await screen.findByRole("dialog", { name: "Put Haddad Holdings HQ fit-out on hold" });
            expect(details).toHaveTextContent("StatusActive → On hold");
            expect(within(details).getByText("Waiting for its time")).toBeInTheDocument();
            await userEvent.click(within(details).getByRole("button", { name: "Cancel the change" }));
            await waitFor(() => expect(cancelled).toEqual([hold.id]));
            expect(await screen.findByText("Change cancelled")).toBeInTheDocument();
        });

        it("is admins' page too, with what Proton keeps track of for them", async () => {
            renderApp("/design/calendar", personas.designAdmin,
                http.get("/api/meetings", () => HttpResponse.json([])),
                followUps(),
                ...projectHandlers);
            expect(await screen.findByRole("heading", { name: "Calendar" })).toBeInTheDocument();
            expect(await screen.findByText("0 meetings and 3 follow-ups in September")).toBeInTheDocument();
            expect(within(screen.getByRole("group", { name: "Tuesday, September 29, 2026" })).getByRole("button", { name: /Send the lighting plan/ })).toBeInTheDocument();
        });

        it("isn't asked for by someone who doesn't use Proton", async () => {
            const asked: URLSearchParams[] = [];
            renderApp("/design/calendar", withPermissions(personas.designEmployee, { revoke: [P.PROTON_USE] }),
                http.get("/api/meetings", () => HttpResponse.json([invited])),
                followUps(asked),
                ...projectHandlers);
            expect(await screen.findByText("The meetings you can see in Design, a month at a time")).toBeInTheDocument();
            expect(await screen.findByText("0 meetings in September")).toBeInTheDocument();
            expect(asked).toEqual([]);
        });
    });

    it("is site staff's too, for the meetings of Execution", async () => {
        const site = { ...invited, domain: "execution", project: { ...invited.project!, title: "Achrafieh Towers lobby" }, topic: "Slab inspection" };
        renderApp("/execution/calendar", personas.executionEmployee,
            http.get("/api/meetings", () => HttpResponse.json([site])),
            ...projectHandlers);
        expect(await screen.findByText(/The meetings you can see in Execution/)).toBeInTheDocument();
        await userEvent.click(screen.getByRole("button", { name: "Next month" }));
        await userEvent.click(await screen.findByRole("button", { name: /Slab inspection/ }));
        expect(await screen.findByRole("dialog", { name: "Slab inspection" })).toBeInTheDocument();
    });
});
