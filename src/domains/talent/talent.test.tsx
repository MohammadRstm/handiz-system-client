import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { personas } from "@/test/personas";
import { renderApp } from "@/test/renderApp";
import { jobOf, liveTalent } from "./talentTestKit";

const rami = personas.talentAdmin;

beforeEach(() => {
    URL.createObjectURL = vi.fn(() => "blob:cv");
    URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.restoreAllMocks());

const rowsOf = () => screen.getAllByRole("row").slice(1);

describe("the Jobs page", () => {
    it("lists every job with its state and how many applied, and the general applications", async () => {
        const live = liveTalent();
        renderApp("/talent/jobs", rami, ...live.handlers);
        expect(await screen.findByRole("heading", { name: "Jobs" })).toBeInTheDocument();
        await screen.findByRole("row", { name: /Site engineer/ });
        const [engineer, designer] = rowsOf();
        expect(engineer).toHaveTextContent("Beirut, Lebanon · On site · Full time");
        expect(engineer).toHaveTextContent("Open");
        expect(engineer).toHaveTextContent("1 new");
        expect(engineer).toHaveTextContent("2027");
        expect(engineer).toHaveTextContent("Rana");
        expect(designer).toHaveTextContent("Draft");
        expect(screen.getByRole("link", { name: /General applications/ })).toHaveAttribute("href", "/talent/applicants");

        await userEvent.click(screen.getByRole("button", { name: /^Drafts/ }));
        expect(rowsOf()).toHaveLength(1);
        expect(rowsOf()[0]).toHaveTextContent("Interior designer");
    });

    it("offers New job only to whoever may manage the jobs", async () => {
        const live = liveTalent({ canManage: false });
        renderApp("/talent/jobs", rami, ...live.handlers);
        await screen.findByRole("row", { name: /Site engineer/ });
        expect(screen.queryByRole("button", { name: "New job" })).toBeNull();
    });

    it("writes a new job as a draft, requirements in the order chosen, and opens its page", async () => {
        const live = liveTalent();
        renderApp("/talent/jobs", rami, ...live.handlers);
        await userEvent.click(await screen.findByRole("button", { name: "New job" }));
        const form = await screen.findByRole("dialog", { name: "New job" });

        // nothing goes until it is whole
        await userEvent.click(within(form).getByRole("button", { name: "Save draft" }));
        expect(within(form).getByText("Give the job a title.")).toBeInTheDocument();
        expect(within(form).getByText("Describe the job in at least 20 characters.")).toBeInTheDocument();
        expect(within(form).getByText("At least 3 characters.")).toBeInTheDocument();
        expect(live.box.saved).toEqual([]);

        await userEvent.type(within(form).getByLabelText(/^Title/), "Site engineer");
        await userEvent.click(within(form).getByLabelText("Country"));
        await userEvent.click(await screen.findByRole("option", { name: "Lebanon" }));
        await userEvent.type(within(form).getByLabelText("City"), "bei");
        await userEvent.click(await screen.findByRole("option", { name: /Beirut/ }));
        await userEvent.type(within(form).getByLabelText(/^Description/), "Run our residential sites from the slab to the keys.");
        await userEvent.type(within(form).getByLabelText("Requirement 1"), "Five years on residential sites");
        await userEvent.click(within(form).getByRole("button", { name: "Add a requirement" }));
        await userEvent.type(within(form).getByLabelText("Requirement 2"), "Revit");
        // the first is a must-have, a new one a nice-to-have, until switched
        expect(within(form).getByRole("switch", { name: "Requirement 1 is a must-have" })).toHaveAttribute("aria-checked", "true");
        expect(within(form).getByRole("switch", { name: "Requirement 2 is a must-have" })).toHaveAttribute("aria-checked", "false");
        await userEvent.click(within(form).getByRole("button", { name: "Move requirement 2 up" }));
        expect(within(form).getByLabelText("Requirement 1")).toHaveValue("Revit");
        expect(within(form).getByRole("button", { name: "Move requirement 1 up" })).toBeDisabled();

        // the pay can be shown only once there is one
        expect(within(form).getByRole("switch", { name: "Show the pay on the careers page" })).toBeDisabled();
        await userEvent.type(within(form).getByLabelText("Pay from"), "1200");
        await userEvent.type(within(form).getByLabelText("Pay up to"), "1800");
        await userEvent.click(within(form).getByRole("switch", { name: "Show the pay on the careers page" }));
        await userEvent.click(within(form).getByRole("button", { name: "Save draft" }));

        await waitFor(() => expect(live.box.saved).toHaveLength(1));
        expect(live.box.saved[0]).toEqual({
            method: "POST",
            body: {
                title: "Site engineer", country: "Lebanon", city: "Beirut", workplace: "on_site", contractType: "full_time",
                description: "Run our residential sites from the slab to the keys.", payMin: 1200, payMax: 1800, payCurrency: "USD", payShown: true,
                portfolio: "not_asked", closesOn: null, ownerId: null,
                requirements: [{ text: "Revit", mustHave: false }, { text: "Five years on residential sites", mustHave: true }],
            },
        });
        expect(await screen.findByRole("heading", { name: "Site engineer" })).toBeInTheDocument();
    });
});

describe("a job's page", () => {
    it("shows who applied, how many are at each step and where they came from, and what the careers page shows", async () => {
        const live = liveTalent();
        renderApp("/talent/jobs/1", rami, ...live.handlers);
        expect(await screen.findByRole("heading", { name: "Site engineer" })).toBeInTheDocument();
        await screen.findByRole("row", { name: /Nour Haddad/ });
        expect(live.box.asked).toContain("1");
        expect(rowsOf().map((r) => r.textContent)).toEqual([expect.stringContaining("Nour Haddad"), expect.stringContaining("Karim Aoun")]);
        expect(rowsOf()[1]).toHaveTextContent("Linkedin");
        expect(within(rowsOf()[1]).getByLabelText("Has a note")).toBeInTheDocument();
        expect(screen.getByText("From Careers page 1 · Linkedin 1")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /^New/ })).toHaveTextContent("1");
        expect(screen.getByRole("button", { name: /^Interview/ })).toHaveTextContent("1");
        // steps nobody is at aren't offered
        expect(screen.queryByRole("button", { name: /^Hired/ })).toBeNull();
        expect(screen.getByText("Five years on residential sites")).toBeInTheDocument();
        expect(screen.getByText("AutoCAD")).toBeInTheDocument();

        // a job people applied to is closed, never deleted
        expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
        await userEvent.click(screen.getByRole("button", { name: "Close" }));
        await waitFor(() => expect(live.box.states).toEqual(["close"]));
    });

    it("says why a job can't open yet", async () => {
        const live = liveTalent({
            job: jobOf(2, { title: "Interior designer", status: "draft", takingApplications: false }),
            stateError: { status: 422, code: "job_not_ready", message: "Give the job at least one must-have before opening it." },
        });
        renderApp("/talent/jobs/2", rami, ...live.handlers);
        await userEvent.click(await screen.findByRole("button", { name: "Open" }));
        expect(await screen.findByText("Give the job at least one must-have before opening it.")).toBeInTheDocument();
        expect(live.box.states).toEqual([]);
    });

    it("deletes a job nobody applied to, after asking", async () => {
        const live = liveTalent({ job: jobOf(2, { title: "Interior designer", status: "draft", takingApplications: false }) });
        renderApp("/talent/jobs/2", rami, ...live.handlers);
        await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
        const ask = await screen.findByRole("dialog", { name: "Delete Interior designer?" });
        await userEvent.click(within(ask).getByRole("button", { name: "Delete" }));
        await waitFor(() => expect(live.box.deleted).toEqual(["job 2"]));
        expect(await screen.findByRole("heading", { name: "Jobs" })).toBeInTheDocument();
    });

    it("lets whoever only sees the jobs look, not change them", async () => {
        const live = liveTalent({ canManage: false });
        renderApp("/talent/jobs/1", rami, ...live.handlers);
        await userEvent.click(await screen.findByRole("row", { name: /Nour Haddad/ }));
        const window = await screen.findByRole("dialog", { name: /Nour Haddad/ });
        expect(within(window).getByRole("button", { name: "Status" })).toBeDisabled();
        expect(within(window).queryByRole("button", { name: "Save" })).toBeNull();
        expect(within(window).queryByRole("button", { name: /Delete person/ })).toBeNull();
        expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Add someone" })).toBeNull();
    });
});

describe("an applicant's window", () => {
    it("shows the CV beside their answers, and moves them on with a note, telling them only when asked", async () => {
        const live = liveTalent();
        renderApp("/talent/jobs/1", rami, ...live.handlers);
        await userEvent.click(await screen.findByRole("row", { name: /Nour Haddad/ }));
        const window = await screen.findByRole("dialog", { name: /Nour Haddad/ });
        // the PDF is read through its short link and shown from memory, never framed from the store
        expect(await within(window).findByTitle("Nour Haddad's CV")).toHaveAttribute("src", "blob:cv");
        expect(live.box.cvLinks).toBe(1);
        expect(within(window).getByRole("link", { name: "nour@mail.test" })).toHaveAttribute("href", "mailto:nour@mail.test");
        expect(within(window).getByRole("link", { name: "https://nour.example/work" })).toHaveAttribute("rel", "noopener noreferrer nofollow");
        expect(within(window).getByText("Can work there").nextElementSibling).toHaveTextContent("Yes");
        expect(within(window).getByText("Kept for other roles").nextElementSibling).toHaveTextContent("Yes, they agreed to it");

        // telling them is offered only for Not selected
        expect(within(window).queryByRole("switch", { name: "Tell them by email" })).toBeNull();
        await userEvent.click(within(window).getByRole("button", { name: "Status" }));
        await userEvent.click(await screen.findByRole("option", { name: "Not selected" }));
        const tell = within(window).getByRole("switch", { name: "Tell them by email" });
        expect(tell).toHaveAttribute("aria-checked", "false");
        await userEvent.click(tell);
        await userEvent.type(within(window).getByLabelText("Note"), "Good, but no site experience yet");
        await userEvent.click(within(window).getByRole("button", { name: "Save" }));

        await waitFor(() => expect(live.box.notes).toEqual([{ id: 1, note: "Good, but no site experience yet" }]));
        expect(live.box.statuses).toEqual([{ id: 1, body: { status: "not_selected", tellApplicant: true } }]);
        // they are told once
        expect(await within(window).findByText(/They were told by email on/)).toBeInTheDocument();
        expect(within(window).queryByRole("switch", { name: "Tell them by email" })).toBeNull();
    });

    it("opens an application, or only its CV, from a link, and changes nothing by it", async () => {
        const live = liveTalent();
        renderApp("/talent/applicants?application=1", rami, ...live.handlers);
        const window = await screen.findByRole("dialog", { name: /Nour Haddad/ });
        expect(await within(window).findByTitle("Nour Haddad's CV")).toBeInTheDocument();
        expect(within(window).getByRole("button", { name: "Save" })).toBeDisabled();
        expect(live.box.statuses).toEqual([]);
    });

    it("shows only the CV when the link asks for it", async () => {
        const live = liveTalent();
        renderApp("/talent/applicants?application=1&cv=1", rami, ...live.handlers);
        const window = await screen.findByRole("dialog", { name: "Nour Haddad's CV" });
        expect(await within(window).findByTitle("Nour Haddad's CV")).toBeInTheDocument();
        expect(within(window).queryByRole("button", { name: "Save" })).toBeNull();
    });

    it("moves someone on without telling them unless asked", async () => {
        const live = liveTalent();
        renderApp("/talent/jobs/1", rami, ...live.handlers);
        await userEvent.click(await screen.findByRole("row", { name: /Nour Haddad/ }));
        const window = await screen.findByRole("dialog", { name: /Nour Haddad/ });
        await userEvent.click(within(window).getByRole("button", { name: "Status" }));
        await userEvent.click(await screen.findByRole("option", { name: "Shortlisted" }));
        await userEvent.click(within(window).getByRole("button", { name: "Save" }));
        await waitFor(() => expect(live.box.statuses).toEqual([{ id: 1, body: { status: "shortlisted", tellApplicant: false } }]));
        expect(live.box.notes).toEqual([]);
    });

    it("downloads a Word CV instead of showing it", async () => {
        const live = liveTalent();
        const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
        renderApp("/talent/jobs/1", rami, ...live.handlers);
        await userEvent.click(await screen.findByRole("row", { name: /Karim Aoun/ }));
        const window = await screen.findByRole("dialog", { name: /Karim Aoun/ });
        expect(within(window).getByText("A Word file can't be shown here.")).toBeInTheDocument();
        expect(live.box.cvLinks).toBe(0);
        await userEvent.click(within(window).getByRole("button", { name: "Download the CV" }));
        await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
        expect(live.box.cvLinks).toBe(1);
    });

    it("puts someone forward for another job, with no email to them", async () => {
        const live = liveTalent();
        renderApp("/talent/jobs/1", rami, ...live.handlers);
        await userEvent.click(await screen.findByRole("row", { name: /Nour Haddad/ }));
        const window = await screen.findByRole("dialog", { name: /Nour Haddad/ });
        await userEvent.click(within(window).getByRole("button", { name: "Put forward" }));
        const pick = await screen.findByRole("dialog", { name: "Put forward for another job" });
        await userEvent.click(within(pick).getByLabelText("Job"));
        // the job they applied to isn't offered
        expect(screen.queryByRole("option", { name: /Site engineer/ })).toBeNull();
        await userEvent.click(await screen.findByRole("option", { name: "Interior designer (Draft)" }));
        await userEvent.click(within(pick).getByRole("button", { name: "Put forward" }));
        await waitFor(() => expect(live.box.considered).toEqual([{ id: 1, jobId: 2 }]));
        expect(await screen.findByRole("dialog", { name: /Nour Haddad/ })).toHaveTextContent("Interior designer");
    });

    it("deletes a person and everything they sent, after saying it can't be undone", async () => {
        const live = liveTalent();
        renderApp("/talent/jobs/1", rami, ...live.handlers);
        await userEvent.click(await screen.findByRole("row", { name: /Karim Aoun/ }));
        const window = await screen.findByRole("dialog", { name: /Karim Aoun/ });
        await userEvent.click(within(window).getByRole("button", { name: /Delete person/ }));
        const ask = await screen.findByRole("dialog", { name: "Delete Karim Aoun for good?" });
        expect(ask).toHaveTextContent("It can't be undone.");
        await userEvent.click(within(ask).getByRole("button", { name: /Delete for good/ }));
        await waitFor(() => expect(live.box.deleted).toEqual(["applicant 102"]));
        await waitFor(() => expect(screen.queryByRole("dialog", { name: /Karim Aoun/ })).toBeNull());
    });
});

describe("the Applicants page", () => {
    it("starts on the general applications, and shows any job's chosen at the top", async () => {
        const live = liveTalent();
        renderApp("/talent/applicants", rami, ...live.handlers);
        expect(await screen.findByRole("heading", { name: "Applicants" })).toBeInTheDocument();
        await screen.findByRole("row", { name: /Lina Saab/ });
        expect(live.box.asked[0]).toBeNull();
        expect(rowsOf()).toHaveLength(1);
        expect(rowsOf()[0]).toHaveTextContent("Added by staff");

        await userEvent.click(screen.getByRole("button", { name: "Applied to" }));
        await userEvent.click(await screen.findByRole("option", { name: /Site engineer/ }));
        await screen.findByRole("row", { name: /Nour Haddad/ });
        expect(live.box.asked.at(-1)).toBe("1");
        expect(rowsOf()).toHaveLength(2);
    });

    it("adds someone whose CV came another way, checking the form first", async () => {
        const live = liveTalent();
        renderApp("/talent/applicants", rami, ...live.handlers);
        await userEvent.click(await screen.findByRole("button", { name: "Add someone" }));
        const form = await screen.findByRole("dialog", { name: "Add someone" });
        await userEvent.click(within(form).getByRole("button", { name: "Add" }));
        expect(within(form).getByText("Enter their name.")).toBeInTheDocument();
        expect(within(form).getByText("Enter a valid email address.")).toBeInTheDocument();
        expect(within(form).getByText("Choose their CV.")).toBeInTheDocument();
        expect(live.box.added).toEqual([]);

        await userEvent.type(within(form).getByLabelText(/^Name/), "Sami Khoury");
        await userEvent.type(within(form).getByLabelText(/^Email/), "sami@mail.test");
        await userEvent.type(within(form).getByLabelText("Where they came from"), "A referral");
        await userEvent.upload(within(form).getByLabelText(/^CV/), new File(["%PDF-1.7"], "sami.pdf", { type: "application/pdf" }));
        const append = vi.spyOn(FormData.prototype, "append");
        await userEvent.click(within(form).getByRole("button", { name: "Add" }));

        await waitFor(() => expect(live.box.added).toHaveLength(1));
        expect(live.box.added[0]).toMatch(/^multipart\/form-data/);
        const sent = Object.fromEntries(append.mock.calls.map(([name, value]) => [name, value]));
        // the general applications: no job, and nothing for the fields left empty
        expect(Object.keys(sent).sort()).toEqual(["cv", "email", "heardFrom", "name"]);
        expect(sent).toMatchObject({ name: "Sami Khoury", email: "sami@mail.test", heardFrom: "A referral" });
        expect((sent.cv as File).name).toBe("sami.pdf");
        expect(await screen.findByRole("dialog", { name: /Sami Khoury/ })).toBeInTheDocument();
    });

    it("keeps whoever can't see Talent out", async () => {
        const live = liveTalent();
        renderApp("/talent/jobs", personas.designAdmin, ...live.handlers);
        await waitFor(() => expect(screen.queryByRole("heading", { name: "Jobs" })).toBeNull());
        expect(live.box.asked).toEqual([]);
    });
});
