import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { site, siteHandlers } from "@/test/fixtures/site";
import type { Schemas } from "@/api/types";
import recordsJson from "@/test/fixtures/site/siteRecords.json";
import { personas } from "@/test/personas";
import { renderApp } from "@/test/renderApp";
import { savedVoice, stubVoice } from "@/test/voice";

const records = recordsJson as unknown as Schemas["SiteRecordsResponse"];
const tarek = personas.executionEmployee;

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-30T09:00:00Z"));
});
afterEach(() => vi.useRealTimers());

const sites = [
    { id: 30, title: "Mar Mikhael loft renovation", clientName: "Karam family", status: "active", location: "Mar Mikhael", assignedAt: "2026-09-01T08:00:00Z" },
    { id: 31, title: "Dbayeh marina villa", clientName: "Marina SAL", status: "hold", location: null, assignedAt: "2026-08-01T08:00:00Z" },
];
const log = (id: number, body: string, createdAt: string, canEdit = false, project = sites[0]) => ({
    id, project: { id: project.id, title: project.title }, person: { id: tarek.id, name: "Tarek Nasser" }, body, createdAt, updatedAt: null, canEdit, voiceNote: null as unknown,
    photos: [] as unknown[], voiceTranscript: null as string | null,
});
const myLogs = [
    log(3, "The glue shipment is delayed until tomorrow.", "2026-09-30T14:00:00Z", true),
    log(2, "Concrete shipment arrived with 3 bags missing.", "2026-09-30T11:00:00Z", true),
    log(1, "Scaffolding up on the north side.", "2026-09-28T09:00:00Z", false, sites[1]),
];
const page = (items: unknown[]) => ({ items, page: 1, pageSize: 25, totalCount: items.length });

describe("a site staff member's daily log", () => {
    it("is their home, and keeps each log apart under its day, newest first", async () => {
        renderApp("/execution", tarek,
            http.get("/api/me/sites", () => HttpResponse.json(sites)),
            http.get("/api/me/site-logs", () => HttpResponse.json(page(myLogs))),
            ...siteHandlers);
        expect(await screen.findByRole("heading", { name: "Daily log" })).toBeInTheDocument();
        const today = await screen.findByRole("list", { name: "Logs of Wednesday, September 30, 2026" });
        expect(within(today).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
            expect.stringContaining("The glue shipment is delayed until tomorrow."),
            expect.stringContaining("Concrete shipment arrived with 3 bags missing."),
        ]);
        const earlier = screen.getByRole("list", { name: "Logs of Monday, September 28, 2026" });
        expect(earlier).toHaveTextContent("Dbayeh marina villa");
        // today's can still be changed, an earlier day's can't
        expect(within(today).getAllByRole("button", { name: "Edit" })).toHaveLength(2);
        expect(within(earlier).queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
        // no hours, no projects list, no meetings
        expect(screen.queryByRole("button", { name: "Log work" })).not.toBeInTheDocument();
    });

    it("writes a log for the site picked, saying what is missing first", async () => {
        const sent: unknown[] = [];
        renderApp("/execution/daily-log", tarek,
            http.get("/api/me/sites", () => HttpResponse.json(sites)),
            http.post("/api/projects/:id/site-logs", async ({ params, request }) => {
                sent.push({ projectId: Number(params.id), ...(await request.json() as object) });
                return HttpResponse.json(log(9, "Tiles delivered, two boxes cracked.", "2026-09-30T09:00:00Z", true, sites[1]), { status: 201 });
            }),
            ...siteHandlers);
        const form = await screen.findByRole("form", { name: "Write a log" });
        await userEvent.click(within(form).getByRole("button", { name: "Save log" }));
        expect(within(form).getByText("Write what happened, record a voice note or add a photo.")).toBeInTheDocument();
        expect(sent).toEqual([]);
        await userEvent.click(within(form).getByLabelText("Site"));
        await userEvent.click(screen.getByRole("option", { name: "Dbayeh marina villa" }));
        await userEvent.type(within(form).getByLabelText("What happened?"), "  Tiles delivered, two boxes cracked.  ");
        await userEvent.click(within(form).getByRole("button", { name: "Save log" }));
        await waitFor(() => expect(sent).toEqual([{ projectId: 31, body: "Tiles delivered, two boxes cracked.", voiceFileId: null, photoIds: [] }]));
        await waitFor(() => expect(within(form).getByLabelText("What happened?")).toHaveValue(""));
    });

    it("changes a log of today in place", async () => {
        const sent: unknown[] = [];
        renderApp("/execution/daily-log", tarek,
            http.get("/api/me/sites", () => HttpResponse.json(sites)),
            http.get("/api/me/site-logs", () => HttpResponse.json(page(myLogs))),
            http.put("/api/site-logs/:id", async ({ params, request }) => {
                sent.push({ id: Number(params.id), ...(await request.json() as object) });
                return HttpResponse.json({ ...myLogs[0], body: "The glue arrives on Friday." });
            }),
            ...siteHandlers);
        const today = await screen.findByRole("list", { name: "Logs of Wednesday, September 30, 2026" });
        await userEvent.click(within(today).getAllByRole("button", { name: "Edit" })[0]);
        const box = within(today).getByLabelText("Change the log");
        await userEvent.clear(box);
        await userEvent.type(box, "The glue arrives on Friday.");
        await userEvent.click(within(today).getByRole("button", { name: "Save" }));
        await waitFor(() => expect(sent).toEqual([{ id: 3, body: "The glue arrives on Friday.", voiceFileId: null, photoIds: [] }]));
    });

    it("saves a log that is only a voice note, and says what is missing when there is neither", async () => {
        const voice = stubVoice();
        const sent: unknown[] = [];
        renderApp("/execution/daily-log", tarek,
            http.get("/api/me/sites", () => HttpResponse.json(sites)),
            http.post("/api/files/voice", () => HttpResponse.json(savedVoice(44), { status: 201 })),
            http.post("/api/projects/:id/site-logs", async ({ params, request }) => {
                sent.push({ projectId: Number(params.id), ...(await request.json() as object) });
                return HttpResponse.json({ ...log(9, "", "2026-09-30T09:00:00Z", true), voiceNote: savedVoice(44) }, { status: 201 });
            }),
            ...siteHandlers);
        const form = await screen.findByRole("form", { name: "Write a log" });
        // the words are no longer marked required
        expect(within(form).getByText("What happened?")).not.toHaveClass("required");
        await userEvent.click(within(form).getByRole("button", { name: "Save log" }));
        expect(within(form).getByText("Write what happened, record a voice note or add a photo.")).toBeInTheDocument();
        await userEvent.click(within(form).getByRole("button", { name: "Record a voice note" }));
        await userEvent.click(await within(form).findByRole("button", { name: "Done" }));
        // recorded: a player with Remove, and the error is gone, live
        expect(await within(form).findByRole("button", { name: "Play voice note" })).toBeInTheDocument();
        expect(within(form).queryByText("Write what happened, record a voice note or add a photo.")).not.toBeInTheDocument();
        await userEvent.click(within(form).getByRole("button", { name: "Save log" }));
        await waitFor(() => expect(sent).toEqual([{ projectId: 30, body: "", voiceFileId: 44, photoIds: [] }]));
        // saved: the form is empty again
        expect(await within(form).findByRole("button", { name: "Record a voice note" })).toBeInTheDocument();
        expect(voice.stopTrack).toHaveBeenCalled();
        voice.restore();
    });

    it("plays a log's voice note, and lets today's be removed in an edit", async () => {
        const voice = stubVoice();
        const sent: unknown[] = [];
        const withVoice = { ...log(5, "", "2026-09-30T08:00:00Z", true), voiceNote: savedVoice(61) };
        renderApp("/execution/daily-log", tarek,
            http.get("/api/me/sites", () => HttpResponse.json(sites)),
            http.get("/api/me/site-logs", () => HttpResponse.json(page([withVoice, myLogs[2]]))),
            http.get("/api/files/61", () => new HttpResponse(new Blob(["x"], { type: "audio/webm" }))),
            http.put("/api/site-logs/:id", async ({ params, request }) => {
                sent.push({ id: Number(params.id), ...(await request.json() as object) });
                return HttpResponse.json({ ...withVoice, body: "Poured the slab.", voiceNote: null });
            }),
            ...siteHandlers);
        const today = await screen.findByRole("list", { name: "Logs of Wednesday, September 30, 2026" });
        await waitFor(() => expect(within(today).getByRole("button", { name: "Play voice note" })).toBeEnabled());
        await userEvent.click(within(today).getByRole("button", { name: "Play voice note" }));
        expect(voice.play).toHaveBeenCalled();
        await userEvent.click(within(today).getByRole("button", { name: "Edit" }));
        // a log with only a voice note keeps its place; removing it leaves nothing, so the words are asked for
        await userEvent.click(within(today).getByRole("button", { name: "Remove" }));
        expect(within(today).getByText("Write what happened, record a voice note or add a photo.")).toBeInTheDocument();
        expect(within(today).getByRole("button", { name: "Save" })).toBeDisabled();
        await userEvent.type(within(today).getByLabelText("Change the log"), "Poured the slab.");
        await userEvent.click(within(today).getByRole("button", { name: "Save" }));
        await waitFor(() => expect(sent).toEqual([{ id: 5, body: "Poured the slab.", voiceFileId: null, photoIds: [] }]));
        voice.restore();
    });

    it("saves a log that is only photos, and shows a log's photos and its voice note in words", async () => {
        const voice = stubVoice();
        const sent: unknown[] = [];
        const photo = (id: number, name: string): Schemas["FileResponse"] =>
            ({ id, name, mimeType: "image/webp", kind: "image", sizeBytes: 900, createdAt: "2026-09-30T07:00:00Z" });
        const transcribed = {
            ...log(6, "", "2026-09-30T07:00:00Z", false), voiceNote: savedVoice(62),
            voiceTranscript: "The tiles for the second floor came in the wrong colour.", photos: [photo(71, "tiles.webp"), photo(72, "pallet.webp")],
        };
        renderApp("/execution/daily-log", tarek,
            http.get("/api/me/sites", () => HttpResponse.json(sites)),
            http.get("/api/me/site-logs", () => HttpResponse.json(page([transcribed]))),
            http.get("/api/files/:id", () => new HttpResponse(new Blob(["x"], { type: "image/webp" }))),
            http.post("/api/files", () => HttpResponse.json(photo(81, "slab.jpg"), { status: 201 })),
            http.post("/api/projects/:id/site-logs", async ({ params, request }) => {
                sent.push({ projectId: Number(params.id), ...(await request.json() as object) });
                return HttpResponse.json({ ...log(9, "", "2026-09-30T09:00:00Z", true), photos: [photo(81, "slab.jpg")] }, { status: 201 });
            }),
            ...siteHandlers);

        // a log's voice note in words, under the recording, and its photos
        const earlier = await screen.findByRole("list", { name: "Logs of Wednesday, September 30, 2026" });
        expect(within(earlier).getByLabelText("The voice note in words")).toHaveTextContent("The tiles for the second floor came in the wrong colour.");
        expect(within(earlier).getByLabelText("2 photos")).toBeInTheDocument();
        expect(await within(earlier).findByRole("img", { name: "tiles.webp" })).toBeInTheDocument();

        // photos alone are a log
        const form = screen.getByRole("form", { name: "Write a log" });
        await userEvent.upload(within(form).getByLabelText("Photos to add"), new File(["jpeg"], "slab.jpg", { type: "image/jpeg" }));
        expect(await within(form).findByRole("button", { name: "Remove slab.jpg" })).toBeInTheDocument();
        await userEvent.click(within(form).getByRole("button", { name: "Save log" }));
        await waitFor(() => expect(sent).toEqual([{ projectId: 30, body: "", voiceFileId: null, photoIds: [81] }]));
        // saved: the form takes new photos again
        expect(await within(form).findByRole("button", { name: "Add photos" })).toBeInTheDocument();
        voice.restore();
    });

    it("asks the API for the site, the days and the words picked", async () => {
        const asked: URLSearchParams[] = [];
        renderApp("/execution/daily-log", tarek,
            http.get("/api/me/sites", () => HttpResponse.json(sites)),
            http.get("/api/me/site-logs", ({ request }) => { asked.push(new URL(request.url).searchParams); return HttpResponse.json(page(myLogs)); }),
            ...siteHandlers);
        await screen.findByRole("list", { name: "Logs of Wednesday, September 30, 2026" });
        await userEvent.click(screen.getByLabelText("Filter by site"));
        await userEvent.click(screen.getByRole("option", { name: "Mar Mikhael loft renovation" }));
        await userEvent.type(screen.getByLabelText("Search the logs"), "glue");
        await waitFor(() => expect(asked.at(-1)?.get("search")).toBe("glue"));
        expect(asked.at(-1)?.get("projectId")).toBe("30");
    });

    it("keeps a closed site in the list, greyed out, since it takes no new logs", async () => {
        const closed = { id: 32, title: "Rawda Residences, Block A", clientName: null, status: "completed", location: null, assignedAt: "2026-07-01T08:00:00Z" };
        renderApp("/execution/daily-log", tarek,
            http.get("/api/me/sites", () => HttpResponse.json([...sites, closed])),
            http.get("/api/me/site-logs", () => HttpResponse.json(page([]))),
            ...siteHandlers);
        const form = await screen.findByRole("form", { name: "Write a log" });
        expect(within(form).getByText("Completed and archived sites take no new logs.")).toBeInTheDocument();
        await userEvent.click(within(form).getByLabelText("Site"));
        expect(screen.getByRole("option", { name: "Rawda Residences, Block A (completed)" })).toHaveAttribute("aria-disabled", "true");
        expect(screen.getByRole("option", { name: "Mar Mikhael loft renovation" })).not.toHaveAttribute("aria-disabled", "true");
    });

    it("lists the sites they oversee, each opening its page", async () => {
        renderApp("/execution/sites", tarek, http.get("/api/me/sites", () => HttpResponse.json(sites)), ...siteHandlers);
        const list = await screen.findByRole("list", { name: "My sites" });
        const cards = within(list).getAllByRole("listitem");
        expect(cards.map((c) => c.textContent)).toEqual([expect.stringContaining("Mar Mikhael loft renovation"), expect.stringContaining("Dbayeh marina villa")]);
        expect(cards[1]).toHaveTextContent("On hold");
    });
});

describe("a site, for an Execution employee", () => {
    it("is their labour and their logs, without expenses or money", async () => {
        const noMoney = { ...site.losingProject, money: null, staff: [{ id: tarek.id, name: "Tarek Nasser" }] };
        renderApp(`/execution/projects/${noMoney.id}`, tarek, http.get("/api/projects/:id", () => HttpResponse.json(noMoney)), ...siteHandlers);
        // they open on the labour, the first part they may open: no overview, payments, accounts, BOQs or supervision
        expect(await screen.findByText("Weekly labour")).toBeInTheDocument();
        expect(screen.getAllByRole("tab", { name: /^(Overview|Client payments|Accounts|BOQs|Supervision|Overall expenses|Site staff)$/ }).map((t) => t.textContent))
            .toEqual(["Overall expenses", "Site staff"]);
        // without expenses to see, the labour has no views to choose between
        expect(screen.queryByRole("tab", { name: "Ground labour" })).not.toBeInTheDocument();
        expect(screen.queryByText("Expenses", { selector: ".kpi-label" })).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Add expenses" })).not.toBeInTheDocument();
        for (const text of ["Project money", "Client payments", "Charged to the client", "Client price", "Material profit", "Site expenses", "Ground labour and profit"]) {
            expect(screen.queryByText(text)).not.toBeInTheDocument();
        }
        expect(screen.queryByRole("button", { name: "More actions" })).not.toBeInTheDocument();
    });

    it("writes its logs in the Site staff part, without choosing the site", async () => {
        const mine = { ...site.losingProject, money: null, staff: [{ id: tarek.id, name: "Tarek Nasser" }] };
        renderApp(`/execution/projects/${mine.id}?part=staff`, tarek, http.get("/api/projects/:id", () => HttpResponse.json(mine)), ...siteHandlers);
        expect(await screen.findByRole("form", { name: "Write a log" })).toBeInTheDocument();
        expect(within(screen.getByRole("form", { name: "Write a log" })).queryByLabelText("Site")).not.toBeInTheDocument();
        expect(screen.queryByText("Weekly labour")).not.toBeInTheDocument();
    });

    it("takes no log from someone who doesn't oversee it", async () => {
        const notMine = { ...site.losingProject, money: null, staff: [{ id: 13, name: "Nour Aziz" }] };
        renderApp(`/execution/projects/${notMine.id}?part=staff`, tarek, http.get("/api/projects/:id", () => HttpResponse.json(notMine)), ...siteHandlers);
        expect(await screen.findByLabelText("Site staff")).toHaveTextContent("Nour Aziz");
        expect(screen.queryByRole("form", { name: "Write a log" })).not.toBeInTheDocument();
    });

    it("shows a colleague's name without a link to their profile, and no email or pay", async () => {
        const notMine = { ...site.losingProject, money: null, staff: [{ id: 13, name: "Nour Aziz" }] };
        renderApp(`/execution/projects/${notMine.id}?part=staff`, tarek, http.get("/api/projects/:id", () => HttpResponse.json(notMine)), ...siteHandlers);
        const panel = await screen.findByLabelText("Site staff");
        const row = (await within(panel).findByText("Nour Aziz")).closest("tr") as HTMLElement;
        expect(within(row).queryByRole("link")).not.toBeInTheDocument();
        expect(row).not.toHaveTextContent("nour@id-indetails.test");
        expect(row).not.toHaveTextContent("month");
    });
});

describe("a site's staff and logs, for admins", () => {
    it("lists the staff in a table: their name opening their profile, their email, their pay and what they cost the site", async () => {
        const withStaff = { ...site.project, staff: [{ id: 13, name: "Nour Aziz" }] };
        renderApp(`/execution/projects/${withStaff.id}?part=staff`, personas.executionAdmin,
            http.get("/api/projects/:id", () => HttpResponse.json(withStaff)), ...siteHandlers);
        const panel = await screen.findByLabelText("Site staff");
        expect(within(panel).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Name", "Email", "Pay", "Cost on this site"]);
        const row = (await within(panel).findByText("Nour Aziz")).closest("tr") as HTMLElement;
        expect(within(row).getByRole("link", { name: /Nour Aziz/ })).toHaveAttribute("href", "/execution/people/13");
        expect(await within(row).findByText("nour@id-indetails.test")).toBeInTheDocument();
        expect(await within(row).findByText("$1,800 / month")).toBeInTheDocument();
        // site staff log no hours, so no share of their pay is counted on a site yet
        expect(within(row).getByText("Not counted yet")).toBeInTheDocument();
        // the daily logs sit under the table
        expect((await screen.findAllByText("Daily logs")).length).toBeGreaterThan(0);
    });

    it("opens the staff window through its link (?staff=edit, as Proton asks), and saves nothing", async () => {
        const sent: unknown[] = [];
        renderApp(`/execution/projects/${site.project.id}?part=staff&staff=edit`, personas.executionAdmin,
            http.put("/api/projects/:id/staff", async ({ request }) => { sent.push(await request.json()); return HttpResponse.json(site.project); }), ...siteHandlers);
        expect(await screen.findByRole("dialog", { name: "Site staff" })).toBeInTheDocument();
        expect(sent).toEqual([]);
    });

    it("keeps the staff window shut through the link for someone who may not edit the site", async () => {
        renderApp(`/execution/projects/${site.project.id}?part=staff&staff=edit`, tarek, ...siteHandlers);
        await screen.findByLabelText("Site staff");
        expect(screen.queryByRole("dialog", { name: "Site staff" })).not.toBeInTheDocument();
    });

    it("change who oversees the site, down to nobody", async () => {
        const sent: unknown[] = [];
        const withStaff = { ...site.project, staff: [{ id: 13, name: "Nour Aziz" }] };
        renderApp(`/execution/projects/${withStaff.id}?part=staff`, personas.executionAdmin,
            http.get("/api/projects/:id", () => HttpResponse.json(withStaff)),
            http.put("/api/projects/:id/staff", async ({ request }) => { sent.push(await request.json()); return HttpResponse.json(withStaff); }),
            ...siteHandlers);
        const panel = await screen.findByLabelText("Site staff");
        await userEvent.click(within(panel).getByRole("button", { name: "Change" }));
        const dialog = await screen.findByRole("dialog", { name: "Site staff" });
        await userEvent.click(await within(dialog).findByRole("button", { name: /Nour Aziz/ }));
        await userEvent.click(within(dialog).getByRole("button", { name: /Tarek Nasser/ }));
        await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
        await waitFor(() => expect(sent).toEqual([{ staffIds: [5] }]));

        // and everyone can be taken off until the site needs them again
        await userEvent.click(within(await screen.findByLabelText("Site staff")).getByRole("button", { name: "Change" }));
        const again = await screen.findByRole("dialog", { name: "Site staff" });
        await userEvent.click(await within(again).findByRole("button", { name: /Nour Aziz/ }));
        await userEvent.click(within(again).getByRole("button", { name: "Save" }));
        await waitFor(() => expect(sent).toEqual([{ staffIds: [5] }, { staffIds: [] }]));
    });

    it("read every site's logs, by person", async () => {
        const asked: URLSearchParams[] = [];
        renderApp("/execution/site-logs", personas.executionAdmin,
            http.get("/api/site-logs", ({ request }) => { asked.push(new URL(request.url).searchParams); return HttpResponse.json(page(myLogs)); }),
            ...siteHandlers);
        expect(await screen.findByRole("heading", { name: "Daily logs" })).toBeInTheDocument();
        const today = await screen.findByRole("list", { name: "Logs of Wednesday, September 30, 2026" });
        expect(today).toHaveTextContent("Tarek Nasser");
        await userEvent.click(screen.getByLabelText("Filter by person"));
        await userEvent.click(await screen.findByRole("option", { name: "Nour Aziz" }));
        await waitFor(() => expect(asked.at(-1)?.get("userId")).toBe("13"));
    });
});

describe("an Execution person's profile", () => {
    it("shows what they recorded, and where", async () => {
        renderApp("/execution/profile", tarek, http.get("/api/me/site-records", () => HttpResponse.json(records)), ...siteHandlers);
        expect(await screen.findByText("Total recorded")).toBeInTheDocument();
        expect(await screen.findByText("expenses + labour weeks")).toBeInTheDocument();
        const recent = (screen.getByText("Recent activity")).closest(".panel") as HTMLElement;
        expect(within(recent).getByText("Plasterboard · Mar Mikhael loft renovation")).toBeInTheDocument();
        const projects = (screen.getAllByText("Projects").find((e) => e.classList.contains("panel-title")))!.closest(".panel") as HTMLElement;
        expect(within(projects).getByText("Mar Mikhael loft renovation")).toBeInTheDocument();
    });

    it("pages their recent activity, ten records at a time", async () => {
        const asked: (string | null)[] = [];
        renderApp("/execution/profile", tarek,
            http.get("/api/me/site-records", ({ request }) => {
                const q = new URL(request.url).searchParams;
                asked.push(`${q.get("recentPage")}/${q.get("recentPageSize")}`);
                return HttpResponse.json({ ...records, recentTotal: 23 });
            }),
            ...siteHandlers);
        const recent = await screen.findByLabelText("Recent activity");
        await waitFor(() => expect(asked).toEqual(["1/10"]));
        await userEvent.click(await within(recent).findByRole("button", { name: /next/i }));
        await waitFor(() => expect(asked.at(-1)).toBe("2/10"));
    });

    it("shows someone else's records to people with employee:view", async () => {
        const asked: string[] = [];
        const nour = { ...site.labourWeek.submittedBy, id: 13 };
        renderApp("/execution/people/13", personas.executionAdmin,
            http.get("/api/employees/:id", () => HttpResponse.json({
                id: nour.id, firstName: "Nour", lastName: "Aziz", email: "nour@id-indetails.test", phone: null, photoFileId: null, position: "Procurement officer",
                team: null, domain: "execution", role: "employee", status: "active", joinedOn: "2026-01-12", online: false, lastSeenAt: null, permissions: [],
            })),
            http.get("/api/employees/:id/site-records", ({ params }) => { asked.push(String(params.id)); return HttpResponse.json(records); }),
            ...siteHandlers);
        expect(await screen.findByText("since Jan 12, 2026")).toBeInTheDocument();
        expect(asked).toEqual(["13"]);
    });
});
