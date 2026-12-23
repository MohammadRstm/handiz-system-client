import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { P } from "@/app/permissions/codes";
import { people, peopleHandlers } from "@/test/fixtures/people";
import { work, workHandlers } from "@/test/fixtures/work";
import { MONEY_AND_HIRING, personas, withPermissions } from "@/test/personas";
import { renderApp } from "@/test/renderApp";
import { money } from "@/shared/format/money";

// A Design admin a super admin has handed the money to: admins don't hold it by default
const nadia = withPermissions(personas.designAdmin, { grant: MONEY_AND_HIRING });
const yara = people.employee;

/** The API's preview of a pay change: September's salary before and after, and one project it re-prices. */
function previews(bodies: unknown[] = [], replaces: unknown[] = []) {
    return http.post("/api/employees/:id/pay/preview", async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({
            effectiveFrom: "2026-09-30",
            replaces,
            months: [{ month: "2026-09-01", salaryBefore: 1600, currencyBefore: "USD", salaryAfter: 1609.09, currencyAfter: "USD", advanceBefore: 0, advanceAfter: 0, advanceCurrency: null }],
            projects: [{ projectId: 3, title: "Villa Mounir interiors", labourBefore: 900, labourAfter: 912.5, profitBefore: 4100, profitAfter: 4087.5, reachesZero: false }],
        });
    });
}

// Wednesday 30 September 2026, noon in Beirut
beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-30T09:00:00Z"));
});
afterEach(() => vi.useRealTimers());

const table = async () => (await screen.findByText("Yara Mansour", { selector: ".tbl *" })).closest("table") as HTMLTableElement;

describe("Employees", () => {
    it("lists everyone with their week, rate and labour cost", async () => {
        renderApp("/design/people", nadia, ...peopleHandlers);
        const t = await table();
        expect(within(t).getByText("Rate")).toBeInTheDocument();
        expect(within(t).getByText("Labour cost")).toBeInTheDocument();
        const row = within(t).getByText("Yara Mansour").closest("tr") as HTMLElement;
        expect(within(row).getByText("$9/h")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Add employee" })).toBeInTheDocument();
    });

    it("keeps pay out of sight without financial:view", async () => {
        renderApp("/design/people", withPermissions(nadia, { revoke: [P.FINANCIAL_VIEW] }), ...peopleHandlers);
        const t = await table();
        expect(within(t).queryByText("Rate")).not.toBeInTheDocument();
        expect(within(t).queryByText("Labour cost")).not.toBeInTheDocument();
        expect(within(t).queryByText("$9/h")).not.toBeInTheDocument();
    });

    it("filters by department and presence", async () => {
        renderApp("/design/people", nadia, ...peopleHandlers);
        const t = await table();
        await userEvent.click(screen.getByRole("button", { name: "Department" }));
        await userEvent.click(screen.getByRole("option", { name: "Interiors" }));
        expect(within(t).queryByText("Yara Mansour")).not.toBeInTheDocument();
        expect(within(t).getByText("Sarah Haddad")).toBeInTheDocument();
        await userEvent.click(screen.getByRole("button", { name: "Online" }));
        expect(await screen.findByText("No employees match")).toBeInTheDocument();
    });

    it("offers Add employee only with employee:invite, even from the link", async () => {
        renderApp("/design/people?invite=1", withPermissions(nadia, { revoke: [P.EMPLOYEE_INVITE] }), ...peopleHandlers);
        await table();
        expect(screen.queryByRole("button", { name: "Add employee" })).not.toBeInTheDocument();
        expect(screen.queryByRole("dialog", { name: "Add employee" })).not.toBeInTheDocument();
    });

    it("leaves hiring and pay to a super admin for a plain Design admin", async () => {
        renderApp("/design/people?invite=1", personas.designAdmin, ...peopleHandlers);
        const t = await table();
        expect(screen.queryByRole("button", { name: "Add employee" })).not.toBeInTheDocument();
        expect(screen.queryByRole("dialog", { name: "Add employee" })).not.toBeInTheDocument();
        expect(within(t).queryByText("Rate")).not.toBeInTheDocument();
        expect(within(t).queryByText("Labour cost")).not.toBeInTheDocument();
    });

    it("shows the plain list of people, without hours, to an admin who can't see everyone's work", async () => {
        renderApp("/design/people", withPermissions(nadia, { revoke: [P.WORK_ENTRY_VIEW_ALL] }), ...peopleHandlers);
        expect(await screen.findByText("Everyone in Design. Their hours show to whoever may see everyone's work.")).toBeInTheDocument();
        expect(screen.queryByText("Hours this week")).not.toBeInTheDocument();
    });

    it("stay closed to an employee without the permissions, and open to one given them", async () => {
        renderApp("/design/people", personas.designEmployee, ...workHandlers);
        expect(await screen.findByText("You don't have access to this page")).toBeInTheDocument();
    });

    it("open as a plain list of people to an employee given only employee:view", async () => {
        const asked: string[] = [];
        renderApp("/design/people", withPermissions(personas.designEmployee, { grant: [P.EMPLOYEE_VIEW] }),
            http.get("/api/work/people", () => { asked.push("work"); return HttpResponse.json([]); }),
            http.get("/api/employees", ({ request }) => {
                asked.push(new URL(request.url).searchParams.get("domain") ?? "");
                return HttpResponse.json({ items: [], page: 1, pageSize: 25, totalCount: 0 });
            }),
            ...workHandlers);
        expect(await screen.findByText("Everyone in Design. Their hours show to whoever may see everyone's work.")).toBeInTheDocument();
        await waitFor(() => expect(asked).toContain("design"));
        expect(asked).not.toContain("work");
        expect(screen.queryByText("Hours this week")).not.toBeInTheDocument();
    });

    it("open to an employee given employee:view and work_entry:view_all", async () => {
        renderApp("/design/people", withPermissions(personas.designEmployee, { grant: [P.EMPLOYEE_VIEW, P.WORK_ENTRY_VIEW_ALL] }), ...peopleHandlers, ...workHandlers);
        expect(await screen.findByRole("heading", { name: "Employees" })).toBeInTheDocument();
    });
});

describe("Add employee", () => {
    const invited = { id: 50, userId: 60, email: "amara@id-indetails.test", role: "employee", domain: "design", status: "pending", expiresAt: "2026-10-07T09:00:00Z", createdAt: "2026-09-30T09:00:00Z" };

    function sendsTo(bodies: unknown[]) {
        return http.post("/api/invitations", async ({ request }) => {
            bodies.push(await request.json());
            return HttpResponse.json(invited, { status: 201 });
        });
    }

    it("invites them with a department, position and pay", async () => {
        const bodies: unknown[] = [];
        renderApp("/design/people?invite=1", nadia, sendsTo(bodies), ...peopleHandlers);
        const dialog = await screen.findByRole("dialog", { name: "Add employee" });
        const send = within(dialog).getByRole("button", { name: "Send invitation" });
        await userEvent.type(within(dialog).getByLabelText("Work email"), "amara@id-indetails.test");
        // pay is required for an employee when the admin sets pay: pressing Send says so
        await userEvent.click(send);
        expect(within(dialog).getByText("Enter their monthly salary.")).toBeInTheDocument();
        await userEvent.type(within(dialog).getByLabelText("Position"), "Junior designer");
        await userEvent.click(within(dialog).getByLabelText("Department"));
        await userEvent.click(screen.getByRole("option", { name: "Interiors" }));
        await userEvent.type(within(dialog).getByLabelText("Monthly salary"), "1800");
        await userEvent.click(send);

        expect(await screen.findByRole("dialog", { name: "Invitation sent" })).toBeInTheDocument();
        const interiors = people.teams.find((t) => t.name === "Interiors")!;
        expect(bodies).toEqual([{
            email: "amara@id-indetails.test", role: "employee", domainCode: "design", teamId: interiors.id,
            position: "Junior designer", pay: { amount: 1800, currency: "USD", overtimeRate: 9.78 },
        }]);
    });

    it("leaves pay out without employee:pay_manage", async () => {
        const bodies: unknown[] = [];
        renderApp("/design/people?invite=1", withPermissions(nadia, { revoke: [P.EMPLOYEE_PAY_MANAGE] }), sendsTo(bodies), ...peopleHandlers);
        const dialog = await screen.findByRole("dialog", { name: "Add employee" });
        expect(within(dialog).queryByLabelText("Monthly salary")).not.toBeInTheDocument();
        // only a super admin can invite a super admin
        expect(within(dialog).queryByRole("tab", { name: "Super admin" })).not.toBeInTheDocument();
        await userEvent.type(within(dialog).getByLabelText("Work email"), "amara@id-indetails.test");
        await userEvent.click(within(dialog).getByLabelText("Department"));
        await userEvent.click(screen.getByRole("option", { name: "Interiors" }));
        await userEvent.click(within(dialog).getByRole("button", { name: "Send invitation" }));
        await screen.findByRole("dialog", { name: "Invitation sent" });
        expect(bodies).toEqual([expect.objectContaining({ role: "employee", domainCode: "design", pay: null })]);
    });

    it("asks an admin's monthly salary: a fixed salary, with no overtime", async () => {
        const bodies: unknown[] = [];
        renderApp("/design/people?invite=1", nadia, sendsTo(bodies), ...peopleHandlers);
        const dialog = await screen.findByRole("dialog", { name: "Add employee" });
        await userEvent.type(within(dialog).getByLabelText("Work email"), "omar@id-indetails.test");
        await userEvent.click(within(dialog).getByRole("tab", { name: "Admin" }));
        // Design's admins belong to a department too
        await userEvent.click(within(dialog).getByLabelText("Department"));
        await userEvent.click(screen.getByRole("option", { name: "Interiors" }));
        expect(within(dialog).getByText("Fixed salary")).toBeInTheDocument();
        expect(within(dialog).queryByLabelText("Overtime rate")).not.toBeInTheDocument();
        await userEvent.click(within(dialog).getByRole("button", { name: "Send invitation" }));
        expect(within(dialog).getByText("Enter their monthly salary.")).toBeInTheDocument();
        await userEvent.type(within(dialog).getByLabelText("Monthly salary"), "2500");
        await userEvent.click(within(dialog).getByRole("button", { name: "Send invitation" }));

        await screen.findByRole("dialog", { name: "Invitation sent" });
        expect(bodies).toEqual([expect.objectContaining({ role: "admin", domainCode: "design", pay: { amount: 2500, currency: "USD" } })]);
    });

    it("suggests an employee's overtime rate, the salary ÷ 184, until it is typed over", async () => {
        const bodies: unknown[] = [];
        renderApp("/design/people?invite=1", nadia, sendsTo(bodies), ...peopleHandlers);
        const dialog = await screen.findByRole("dialog", { name: "Add employee" });
        await userEvent.type(within(dialog).getByLabelText("Work email"), "lina@id-indetails.test");
        await userEvent.type(within(dialog).getByLabelText("Monthly salary"), "4232");
        const overtime = within(dialog).getByLabelText("Overtime rate");
        expect(overtime).toHaveValue("23");
        await userEvent.clear(overtime);
        await userEvent.type(overtime, "25");
        // a changed salary leaves a typed rate alone
        const pay = within(dialog).getByLabelText("Monthly salary");
        await userEvent.clear(pay);
        await userEvent.type(pay, "4600");
        expect(overtime).toHaveValue("25");
        await userEvent.click(within(dialog).getByLabelText("Department"));
        await userEvent.click(screen.getByRole("option", { name: "Interiors" }));
        await userEvent.click(within(dialog).getByRole("button", { name: "Send invitation" }));

        await screen.findByRole("dialog", { name: "Invitation sent" });
        expect(bodies).toEqual([expect.objectContaining({ pay: { amount: 4600, currency: "USD", overtimeRate: 25 } })]);
    });

    it("says why the invitation failed, next to the button", async () => {
        renderApp("/design/people?invite=1", nadia,
            http.post("/api/invitations", () => HttpResponse.json({ type: "conflict", code: "email_taken", message: "Someone already uses that email." }, { status: 409 })),
            ...peopleHandlers);
        const dialog = await screen.findByRole("dialog", { name: "Add employee" });
        await userEvent.type(within(dialog).getByLabelText("Work email"), "yara@id-indetails.test");
        await userEvent.click(within(dialog).getByRole("tab", { name: "Admin" }));
        await userEvent.click(within(dialog).getByLabelText("Department"));
        await userEvent.click(screen.getByRole("option", { name: "Interiors" }));
        await userEvent.type(within(dialog).getByLabelText("Monthly salary"), "2500");
        await userEvent.click(within(dialog).getByRole("button", { name: "Send invitation" }));
        expect(await within(dialog).findByText("Someone already uses that email.")).toBeInTheDocument();
    });
});

describe("Someone's profile", () => {
    it("flags who is on time off in the list and on their profile", async () => {
        const away = http.get("/api/time-off/away", () => HttpResponse.json([{ userId: 9, firstDay: "2026-09-29", lastDay: "2026-10-05" }]));
        renderApp("/design/people", nadia, away, ...peopleHandlers);
        const row = (await screen.findByText("Yara Mansour", { selector: ".tbl *" })).closest("tr") as HTMLElement;
        expect(await within(row).findByText("Off until Oct 5")).toBeInTheDocument();
        expect(screen.getAllByText(/^Off until/)).toHaveLength(1);
    });

    it("flags a person on time off on their profile", async () => {
        renderApp("/design/people/9", nadia,
            http.get("/api/time-off/away", () => HttpResponse.json([{ userId: 9, firstDay: "2026-09-29", lastDay: "2026-10-05" }])),
            ...peopleHandlers);
        expect(await screen.findByRole("heading", { name: "Yara Mansour" })).toBeInTheDocument();
        expect(await screen.findByText("Off until Oct 5")).toBeInTheDocument();
    });

    it("keeps a Design admin in a department too", async () => {
        const updates: unknown[] = [];
        renderApp("/design/people/9", nadia,
            http.get("/api/employees/9", () => HttpResponse.json({ ...yara, role: "admin" })),
            http.put("/api/employees/9", async ({ request }) => { updates.push(await request.json()); return HttpResponse.json(yara); }),
            ...peopleHandlers);
        await userEvent.click(await screen.findByRole("button", { name: "Edit profile" }));
        const dialog = await screen.findByRole("dialog", { name: "Edit Yara's profile" });
        await userEvent.click(within(dialog).getByLabelText("Department"));
        await userEvent.click(await screen.findByRole("option", { name: "Choose a department" }));
        await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
        expect(within(dialog).getByText("Choose the department they work in.")).toBeInTheDocument();
        expect(updates).toEqual([]);
    });

    it("shows their work, overtime and cost to the company", async () => {
        renderApp("/design/people/9", nadia, ...peopleHandlers);
        expect(await screen.findByRole("heading", { name: "Yara Mansour" })).toBeInTheDocument();
        expect(screen.getByText(yara.phone!)).toBeInTheDocument();
        expect(await screen.findByText("Cost to the company")).toBeInTheDocument();
        // what an hour of theirs costs this month, as the API works it out
        await waitFor(() => expect(screen.getByText("Hourly cost").closest(".kpi")).toHaveTextContent("$9/h"));
        expect(screen.getByText("Overtime", { selector: ".panel-title" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Edit profile" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Export timesheet" })).toBeInTheDocument();
        // the hours balance is a company matter
        expect(screen.queryByText("Hours balance")).not.toBeInTheDocument();
    });

    it("shows one overtime figure when the API leaves out what made up missing hours", async () => {
        renderApp("/design/people/9", nadia, ...peopleHandlers);
        await screen.findByText("all time, of the total");
        expect(screen.getByText("Overtime", { selector: ".kpi-label" })).toBeInTheDocument();
        expect(screen.queryByText("Made up", { selector: ".kpi-label" })).toBeNull();
        expect(screen.queryByText("Real overtime", { selector: ".kpi-label" })).toBeNull();
    });

    it("asks for no money without financial:view", async () => {
        let askedForCost = false;
        renderApp("/design/people/9", withPermissions(nadia, { revoke: [P.FINANCIAL_VIEW] }),
            http.get("/api/employees/9/labour-cost", () => { askedForCost = true; return HttpResponse.json(people.labourCost); }),
            ...peopleHandlers);
        await screen.findByText("Hours per week");
        expect(screen.queryByText("Cost to the company")).not.toBeInTheDocument();
        expect(askedForCost).toBe(false);
    });

    it("shows the hours balance to a super admin", async () => {
        renderApp("/design/people/9", personas.superAdmin, ...peopleHandlers);
        expect(await screen.findByText("Hours balance")).toBeInTheDocument();
    });

    it("can't be edited without employee:manage or employee:pay_manage", async () => {
        renderApp("/design/people/9", withPermissions(nadia, { revoke: [P.EMPLOYEE_MANAGE, P.EMPLOYEE_PAY_MANAGE] }), ...peopleHandlers);
        await screen.findByRole("heading", { name: "Yara Mansour" });
        expect(screen.queryByRole("button", { name: "Edit profile" })).not.toBeInTheDocument();
    });

    it("says so when they don't exist", async () => {
        renderApp("/design/people/404", nadia,
            http.get("/api/employees/404", () => HttpResponse.json({ type: "not_found", code: "employee_not_found", message: "No such employee." }, { status: 404 })),
            ...peopleHandlers);
        expect(await screen.findByText("Employee not found")).toBeInTheDocument();
    });

    it("keeps a Design employee in a department", async () => {
        const updates: unknown[] = [];
        renderApp("/design/people/9", nadia,
            http.put("/api/employees/9", async ({ request }) => { updates.push(await request.json()); return HttpResponse.json(yara); }),
            ...peopleHandlers);
        await userEvent.click(await screen.findByRole("button", { name: "Edit profile" }));
        const dialog = await screen.findByRole("dialog", { name: "Edit Yara's profile" });
        await userEvent.click(within(dialog).getByLabelText("Department"));
        await userEvent.click(await screen.findByRole("option", { name: "Choose a department" }));
        await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
        expect(within(dialog).getByText("Choose the department they work in.")).toBeInTheDocument();
        expect(updates).toEqual([]);
    });

    it("lets the person place a new photo before it goes up, and sets the square they placed", async () => {
        // jsdom opens no pictures and draws nothing: a wide photo, and a canvas that records what is cut from it
        const draw = vi.fn();
        vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 2000, height: 1000, close: () => {} })));
        URL.createObjectURL = vi.fn(() => "blob:photo");
        URL.revokeObjectURL = vi.fn();
        vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage: draw } as never);
        vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(new Blob(["square"], { type: "image/webp" })));
        const uploads: string[] = [];
        const photos: unknown[] = [];
        try {
            renderApp("/design/people/9", nadia,
                // (the body isn't read here: jsdom's FormData isn't one msw can always parse; the unit test of the window checks the file)
                http.post("/api/files", ({ request }) => {
                    uploads.push(request.headers.get("content-type") ?? "");
                    return HttpResponse.json({ id: 77, name: "photo.webp", mimeType: "image/webp", kind: "image", sizeBytes: 6, createdAt: "2026-09-30T09:00:00Z" }, { status: 201 });
                }),
                http.put("/api/employees/9", () => HttpResponse.json(yara)),
                http.put("/api/employees/9/photo", async ({ request }) => { photos.push(await request.json()); return HttpResponse.json(yara); }),
                ...peopleHandlers);
            await userEvent.click(await screen.findByRole("button", { name: "Edit profile" }));
            const dialog = await screen.findByRole("dialog", { name: "Edit Yara's profile" });
            fireEvent.change(dialog.querySelector("input[type=file]") as HTMLInputElement, { target: { files: [new File(["pixels"], "yara.jpg", { type: "image/jpeg" })] } });

            // nothing goes up until it is placed
            const placing = await screen.findByRole("dialog", { name: "Position your photo" });
            expect(uploads).toEqual([]);
            fireEvent.keyDown(within(placing).getByRole("group"), { key: "ArrowRight" });
            await userEvent.click(within(placing).getByRole("button", { name: "Use this photo" }));

            // the square cut from where it was placed goes up, not the photo as picked
            await waitFor(() => expect(draw).toHaveBeenCalled());
            await waitFor(() => expect(uploads).toHaveLength(1));
            expect(uploads[0]).toMatch(/^multipart\/form-data/);
            const [, x, y, side] = draw.mock.calls[0] as number[];
            expect(x).toBeCloseTo(500 - 8 / 0.24, 3);
            expect(y).toBeCloseTo(0, 3);
            expect(side).toBeCloseTo(1000, 3);
            await waitFor(() => expect(screen.queryByRole("dialog", { name: "Position your photo" })).not.toBeInTheDocument());

            await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
            await waitFor(() => expect(photos).toEqual([{ fileId: 77 }]));
        } finally {
            vi.unstubAllGlobals();
            vi.restoreAllMocks();
        }
    });

    it("saves an admin's edit, and new pay from a date once its effect is shown", async () => {
        const updates: unknown[] = [];
        const pays: unknown[] = [];
        const previewed: unknown[] = [];
        renderApp("/design/people/9", nadia,
            http.put("/api/employees/9", async ({ request }) => { updates.push(await request.json()); return HttpResponse.json(yara); }),
            http.post("/api/employees/9/pay", async ({ request }) => { pays.push(await request.json()); return HttpResponse.json(people.payHistory[0]); }),
            previews(previewed),
            ...peopleHandlers);
        await userEvent.click(await screen.findByRole("button", { name: "Edit profile" }));
        const dialog = await screen.findByRole("dialog", { name: "Edit Yara's profile" });
        const position = within(dialog).getByLabelText("Position");
        await userEvent.clear(position);
        await userEvent.type(position, "Senior visualiser");
        const pay = await within(dialog).findByLabelText("Monthly salary");
        await userEvent.clear(pay);
        await userEvent.type(pay, "1800");
        // the overtime rate follows the new salary: 1,800 ÷ 184
        expect(within(dialog).getByLabelText("Overtime rate")).toHaveValue("9.78");
        expect(within(dialog).getByLabelText("From when")).toBeInTheDocument();

        // the first press shows what the change does, and saves nothing yet
        await userEvent.click(within(dialog).getByRole("button", { name: "Review the pay change" }));
        const months = await within(dialog).findByRole("table", { name: "Salary by month" });
        expect(within(months).getByText(money.exact(1609.09))).toBeInTheDocument();
        const projects = within(dialog).getByRole("table", { name: "Projects it re-prices" });
        expect(within(projects).getByText("Villa Mounir interiors")).toBeInTheDocument();
        expect(within(projects).getByText(money.exact(4087.5))).toBeInTheDocument();
        expect(updates).toEqual([]);
        expect(pays).toEqual([]);

        await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
        expect(updates).toEqual([{ firstName: "Yara", lastName: "Mansour", phone: yara.phone, position: "Senior visualiser", teamId: yara.team!.id }]);
        const body = { amount: 1800, currency: "USD", overtimeRate: 9.78, effectiveFrom: "2026-09-30" };
        expect(previewed).toEqual([body]);
        expect(pays).toEqual([body]);
    });

    it("goes back from the preview to change the pay, and previews it again", async () => {
        const previewed: unknown[] = [];
        renderApp("/design/people/9", nadia, previews(previewed), ...peopleHandlers);
        await userEvent.click(await screen.findByRole("button", { name: "Edit profile" }));
        const dialog = await screen.findByRole("dialog", { name: "Edit Yara's profile" });
        const pay = await within(dialog).findByLabelText("Monthly salary");
        await userEvent.clear(pay);
        await userEvent.type(pay, "1800");
        await userEvent.click(within(dialog).getByRole("button", { name: "Review the pay change" }));
        await within(dialog).findByRole("table", { name: "Salary by month" });
        await userEvent.click(within(dialog).getByRole("button", { name: "Back" }));
        await userEvent.clear(within(dialog).getByLabelText("Monthly salary"));
        await userEvent.type(within(dialog).getByLabelText("Monthly salary"), "1900");
        // a changed pay needs its own preview
        await userEvent.click(within(dialog).getByRole("button", { name: "Review the pay change" }));
        await within(dialog).findByRole("table", { name: "Salary by month" });
        expect(previewed).toHaveLength(2);
    });

    it("warns against a change of currency, which starts on the 1st", async () => {
        const previewed: unknown[] = [];
        renderApp("/design/people/9", nadia, previews(previewed), ...peopleHandlers);
        await userEvent.click(await screen.findByRole("button", { name: "Edit profile" }));
        const dialog = await screen.findByRole("dialog", { name: "Edit Yara's profile" });
        await within(dialog).findByLabelText("Monthly salary");
        await userEvent.click(within(dialog).getAllByRole("button", { name: "Currency" })[0]);
        await userEvent.click(screen.getByRole("option", { name: "LBP" }));
        expect(within(dialog).getByText(/Changing currency is rarely right/)).toBeInTheDocument();
        // today is the 30th: the change can't start until the 1st of a month
        await userEvent.click(within(dialog).getByRole("button", { name: "Review the pay change" }));
        expect(within(dialog).getByText("A change of currency starts on the 1st of a month.")).toBeInTheDocument();
        expect(previewed).toEqual([]);
    });

    it("changes only the overtime rate, as a pay change with the same salary", async () => {
        const pays: unknown[] = [];
        renderApp("/design/people/9", nadia,
            http.put("/api/employees/9", () => HttpResponse.json(yara)),
            http.post("/api/employees/9/pay", async ({ request }) => { pays.push(await request.json()); return HttpResponse.json(people.payHistory[0]); }),
            previews(),
            ...peopleHandlers);
        await userEvent.click(await screen.findByRole("button", { name: "Edit profile" }));
        const dialog = await screen.findByRole("dialog", { name: "Edit Yara's profile" });
        const overtime = await within(dialog).findByLabelText("Overtime rate");
        expect(overtime).toHaveValue("8.7");
        await userEvent.clear(overtime);
        await userEvent.type(overtime, "10");
        await userEvent.click(within(dialog).getByRole("button", { name: "Review the pay change" }));
        await within(dialog).findByRole("table", { name: "Salary by month" });
        await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));

        await waitFor(() => expect(pays).toEqual([{ amount: 1600, currency: "USD", overtimeRate: 10, effectiveFrom: "2026-09-30" }]));
    });

    it("saves the profile of someone with no pay yet, and sets no pay", async () => {
        const updates: unknown[] = [];
        let paid = false;
        renderApp("/design/people/9", nadia,
            http.get("/api/employees/9/pay", () => HttpResponse.json([])),
            http.put("/api/employees/9", async ({ request }) => { updates.push(await request.json()); return HttpResponse.json(yara); }),
            http.post("/api/employees/9/pay", () => { paid = true; return HttpResponse.json(people.payHistory[0]); }),
            ...peopleHandlers);
        await userEvent.click(await screen.findByRole("button", { name: "Edit profile" }));
        const dialog = await screen.findByRole("dialog", { name: "Edit Yara's profile" });
        await within(dialog).findByLabelText("Monthly salary");
        const position = within(dialog).getByLabelText("Position");
        await userEvent.clear(position);
        await userEvent.type(position, "Senior visualiser");
        await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
        await waitFor(() => expect(updates).toHaveLength(1));
        expect(paid).toBe(false);
    });

    it("shows an admin the sign-in address without letting them change it", async () => {
        renderApp("/design/people/9", nadia, ...peopleHandlers);
        await userEvent.click(await screen.findByRole("button", { name: "Edit profile" }));
        const dialog = await screen.findByRole("dialog", { name: "Edit Yara's profile" });
        expect(within(dialog).getByLabelText("Work email")).toHaveAttribute("readonly");
        expect(within(dialog).getByText("Their sign-in address - changing it needs the permission to change sign-in addresses.")).toBeInTheDocument();
    });

    it("lets someone given only employee:change_email change the address and nothing else", async () => {
        const emails: unknown[] = [];
        let updated = false;
        renderApp("/design/people/9", withPermissions(nadia, { grant: [P.EMPLOYEE_CHANGE_EMAIL], revoke: [P.EMPLOYEE_MANAGE, P.EMPLOYEE_PAY_MANAGE] }),
            http.put("/api/employees/9", () => { updated = true; return HttpResponse.json(yara); }),
            http.put("/api/employees/9/email", async ({ request }) => { emails.push(await request.json()); return HttpResponse.json(yara); }),
            ...peopleHandlers);
        await userEvent.click(await screen.findByRole("button", { name: "Edit profile" }));
        const dialog = await screen.findByRole("dialog", { name: "Edit Yara's profile" });
        // their name, phone and photo need employee:manage
        expect(within(dialog).queryByLabelText("Full name")).toBeNull();
        expect(within(dialog).queryByRole("button", { name: "Photo" })).toBeNull();
        const email = within(dialog).getByLabelText("Work email");
        expect(email).not.toHaveAttribute("readonly");
        await userEvent.clear(email);
        await userEvent.type(email, "yara.m@hourline.test");
        await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
        await waitFor(() => expect(emails).toEqual([{ email: "yara.m@hourline.test" }]));
        expect(updated).toBe(false);
    });

    it("lets pay be changed without the rest of the profile, which it doesn't send", async () => {
        let updated = false;
        const pays: unknown[] = [];
        renderApp("/design/people/9", withPermissions(nadia, { revoke: [P.EMPLOYEE_MANAGE] }),
            http.put("/api/employees/9", () => { updated = true; return HttpResponse.json(yara); }),
            http.post("/api/employees/9/pay", async ({ request }) => { pays.push(await request.json()); return HttpResponse.json(people.payHistory[0]); }),
            previews(),
            ...peopleHandlers);
        await userEvent.click(await screen.findByRole("button", { name: "Edit profile" }));
        const dialog = await screen.findByRole("dialog", { name: "Edit Yara's profile" });
        const pay = await within(dialog).findByLabelText("Monthly salary");
        expect(within(dialog).queryByLabelText("Position")).not.toBeInTheDocument();
        await userEvent.clear(pay);
        await userEvent.type(pay, "1800");
        await userEvent.click(within(dialog).getByRole("button", { name: "Review the pay change" }));
        await within(dialog).findByRole("table", { name: "Salary by month" });
        await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));

        await waitFor(() => expect(pays).toHaveLength(1));
        // the profile itself needs employee:manage
        expect(updated).toBe(false);
    });
});

describe("Your own profile", () => {
    const sarah = { ...personas.designEmployee, phone: "+961 70 123 456" };

    it("shows your work without cost or someone else's actions", async () => {
        renderApp("/design/profile", sarah, ...workHandlers);
        expect(await screen.findByRole("heading", { name: "Sarah Test" })).toBeInTheDocument();
        expect(await screen.findByText("Hours per week")).toBeInTheDocument();
        expect(screen.queryByText("Cost to the company")).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Export timesheet" })).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Send message" })).not.toBeInTheDocument();
    });

    it("shows your overtime, what was made up of it and the real overtime left", async () => {
        const overtime = { allTime: { loggedMinutes: 900, madeUpMinutes: 600, realMinutes: 300 }, thisMonth: { loggedMinutes: 240, madeUpMinutes: 180, realMinutes: 60 } };
        renderApp("/design/profile", sarah,
            http.get("/api/me/work-summary", () => HttpResponse.json({ ...work.summary, totalOvertimeMinutes: 900, overtime })),
            ...workHandlers);
        // the labels show while the figures load
        await screen.findByText("4h this month");
        const figure = (label: string) => screen.getByText(label, { selector: ".kpi-label" }).closest(".kpi");
        expect(figure("Overtime")).toHaveTextContent(/15h.*4h this month/);
        expect(figure("Made up")).toHaveTextContent(/10h.*3h this month/);
        expect(figure("Real overtime")).toHaveTextContent(/5h.*1h this month/);
    });

    it("explains each of your permissions, which were given just to you and which were taken away", async () => {
        renderApp("/design/profile", sarah, ...workHandlers,
            http.get("/api/me/permissions", () => HttpResponse.json([
                { code: "work_entry:create", description: "Log your own hours", explanation: "Log the hours you work on projects.", source: "role" },
                { code: "requirement:view", description: "See requirements", explanation: "See the list of requirements.", source: "role" },
                { code: "client:create", description: "Add clients", explanation: "Add new clients.", source: "granted" },
                { code: "meeting:create", description: "Set meetings", explanation: "Set meetings on projects.", source: "removed" },
            ])));
        await userEvent.click(await screen.findByRole("button", { name: "View permissions" }));
        const dialog = await screen.findByRole("dialog", { name: "Your permissions" });
        expect(await within(dialog).findByText("Log your own hours")).toBeInTheDocument();
        expect(within(dialog).getByText("Employee · 3 permissions · 1 given just to you · 1 taken away")).toBeInTheDocument();
        expect(within(dialog).getByText("Log the hours you work on projects.")).toBeInTheDocument();
        expect(within(dialog).getByText("Taken away from your role")).toBeInTheDocument();
        expect(within(dialog).getByText("meeting:create · your role has it, but it was taken away from you")).toBeInTheDocument();
        expect(within(dialog).getByText("Clients")).toBeInTheDocument();
        expect(within(dialog).getByText("client:create · given just to you")).toBeInTheDocument();
        expect(within(dialog).getByText("work_entry:create")).toBeInTheDocument();
        // nothing to tick: nobody changes their own
        expect(within(dialog).queryByRole("checkbox")).not.toBeInTheDocument();
    });

    it("edits your name and keeps your phone, and leaves position and pay to the admin", async () => {
        const bodies: unknown[] = [];
        renderApp("/design/profile", sarah,
            http.put("/api/me/profile", async ({ request }) => { bodies.push(await request.json()); return HttpResponse.json(sarah); }),
            ...workHandlers);
        await userEvent.click(await screen.findByRole("button", { name: "Edit profile" }));
        const dialog = await screen.findByRole("dialog", { name: "Edit your profile" });
        expect(within(dialog).queryByLabelText("Position")).not.toBeInTheDocument();
        expect(within(dialog).queryByLabelText("Monthly salary")).not.toBeInTheDocument();
        const name = within(dialog).getByLabelText("Full name");
        await userEvent.clear(name);
        await userEvent.type(name, "Sarah Haddad");
        await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
        await waitFor(() => expect(bodies).toEqual([{ firstName: "Sarah", lastName: "Haddad", phone: sarah.phone }]));
    });
});
