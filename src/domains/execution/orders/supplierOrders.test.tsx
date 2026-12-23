import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { personas } from "@/test/personas";
import { renderApp } from "@/test/renderApp";
import type { OrderProject, SupplierOrder, SupplierOrderSummary } from "./supplierOrdersApi";

const tarek = personas.executionEmployee;
const project: OrderProject = { id: 30, title: "Mar Mikhael loft renovation", code: "ID26Q3001-MM", location: "Beirut", status: "active", isOpen: true };
const closedProject: OrderProject = { ...project, id: 31, title: "Dbayeh marina villa", code: "ID26Q2004-DM", status: "completed", isOpen: false };
const person = { id: tarek.id, name: "Tarek Nasser" };

const summary = (id: number, number: string, supplierName: string, extra: Partial<SupplierOrderSummary> = {}): SupplierOrderSummary => ({
    id, number, supplierName, currency: "USD", orderDate: "2026-11-13", total: 879, project, createdBy: person,
    createdAt: "2026-11-13T09:00:00Z", updatedAt: "2026-11-13T09:00:00Z", lastEdited: false, canEdit: true, ...extra,
});

const order = (extra: Partial<SupplierOrder> = {}): SupplierOrder => ({
    id: 7, number: "PO-2026-007", supplierName: "", currency: "USD", orderDate: "2026-11-13",
    content: {
        fields: [{ labelAr: "الهاتف", labelEn: "Phone", value: "03142492", direction: "ltr" }],
        columns: [
            { id: "code", kind: "text", labelAr: "رمز الصنف", labelEn: "Product Code", direction: "ltr", width: 2 },
            { id: "quantity", kind: "quantity", labelAr: "الكمية", labelEn: "Quantity", direction: "ltr", width: 1 },
            { id: "unit_price", kind: "unit_price", labelAr: "السعر الإفرادي", labelEn: "Unit Price", direction: "ltr", width: 1 },
            { id: "amount", kind: "amount", labelAr: "المبلغ الإجمالي", labelEn: "Amount", direction: "ltr", width: 2 },
        ],
        rows: [{ quantity: null, unitPrice: null, discount: null, amount: null, cells: {} }],
        tax: 0, discount: 0, note: null,
    },
    totals: { rows: 0, itemCount: 0, sum: 0, tax: 0, discount: 0, total: 0, otherCurrency: "LBP", otherTotal: 0, lbpPerUsd: 89500, rateFrom: "2026-11-01" },
    amountInWords: { arabic: "فقط صفر دولار أمريكي لا غير", english: "Zero US dollars only" },
    project, createdBy: person, createdAt: "2026-11-13T09:00:00Z", updatedAt: "2026-11-13T09:00:00Z", canEdit: true,
    ...extra,
});

const page = (items: unknown[]) => ({ items, page: 1, pageSize: 25, totalCount: items.length });
const rate = http.get("/api/supplier-orders/rate", () => HttpResponse.json({ date: "2026-11-13", lbpPerUsd: 89500, effectiveFrom: "2026-11-01" }));
const projects = http.get("/api/supplier-orders/projects", () => HttpResponse.json([project, closedProject]));

describe("supplier orders", () => {
    it("lists the person's orders newest first, flags the last edited, and searches them", async () => {
        const searches: (string | null)[] = [];
        renderApp("/execution/supplier-orders", tarek, projects,
            http.get("/api/supplier-orders", ({ request }) => {
                searches.push(new URL(request.url).searchParams.get("search"));
                return HttpResponse.json(page([summary(8, "PO-2026-008", "Khoury Tiles", { lastEdited: true }), summary(7, "PO-2026-007", "SIAB Electric")]));
            }));
        const list = await screen.findByRole("list", { name: "Supplier orders" });
        const items = within(list).getAllByRole("listitem");
        expect(items.map((li) => li.textContent)).toEqual([expect.stringContaining("PO-2026-008"), expect.stringContaining("PO-2026-007")]);
        // orders name no supplier: each shows its project
        expect(items[0]).toHaveTextContent("Mar Mikhael loft renovation");
        expect(items[0]).not.toHaveTextContent("Khoury Tiles");
        expect(items[0]).toHaveTextContent("Last edited");
        expect(items[1]).not.toHaveTextContent("Last edited");
        expect(screen.getByText(/Only you see them/)).toBeInTheDocument();

        await userEvent.type(screen.getByRole("textbox", { name: "Search the orders" }), "PO-2026-008");
        await waitFor(() => expect(searches).toContain("PO-2026-008"));
    });

    it("starts an order on an open project only, and opens it", async () => {
        let created: unknown;
        renderApp("/execution/supplier-orders", tarek, projects, rate,
            http.get("/api/supplier-orders", () => HttpResponse.json(page([]))),
            http.post("/api/projects/30/supplier-orders", async ({ request }) => { created = await request.json(); return HttpResponse.json(order(), { status: 201 }); }),
            http.get("/api/supplier-orders/7", () => HttpResponse.json(order())));
        await userEvent.click(await screen.findByRole("button", { name: "New order" }));
        const dialog = await screen.findByRole("dialog");
        await userEvent.click(within(dialog).getByRole("button", { name: "Create order" }));
        expect(within(dialog).getByText("Choose the project this order is for.")).toBeInTheDocument();

        await userEvent.click(within(dialog).getByLabelText("Project"));
        expect(screen.queryByRole("option", { name: /Dbayeh marina villa/ })).not.toBeInTheDocument();
        await userEvent.click(screen.getByRole("option", { name: /Mar Mikhael loft renovation/ }));
        await userEvent.click(within(dialog).getByRole("button", { name: "Create order" }));
        await waitFor(() => expect(created).toEqual({ currency: "USD" }));
        expect(within(dialog).queryByLabelText("Supplier")).not.toBeInTheDocument();
        expect(await screen.findByRole("heading", { name: /PO-2026-007/ })).toBeInTheDocument();
    });

    it("works out a row's amount and the totals as they are typed, and saves the whole order", async () => {
        let saved: { content: { rows: unknown[] }; updatedAt: string; supplierName: string | null } | undefined;
        renderApp("/execution/supplier-orders/7", tarek, rate,
            http.get("/api/supplier-orders/7", () => HttpResponse.json(order())),
            http.put("/api/supplier-orders/7", async ({ request }) => {
                saved = await request.json() as typeof saved;
                return HttpResponse.json(order({ content: { ...order().content, rows: saved!.content.rows as SupplierOrder["content"]["rows"] }, updatedAt: "2026-11-13T10:00:00Z" }));
            }));
        await screen.findByRole("heading", { name: /PO-2026-007/ });

        // nothing changed yet: nothing to save
        expect(screen.getByRole("button", { name: "Saved" })).toBeDisabled();
        // a row with neither an amount nor a quantity and price: said next to the amount once saving is tried
        await userEvent.type(screen.getByRole("textbox", { name: /^Product Code.*row 1$/ }), "ALP-6114");
        await userEvent.click(screen.getByRole("button", { name: "Save" }));
        expect(await screen.findByText("Row 1: Enter the amount, or the quantity and the unit price.")).toBeInTheDocument();
        expect(saved).toBeUndefined();

        await userEvent.type(screen.getByRole("textbox", { name: /^Quantity.*row 1$/ }), "120");
        await userEvent.type(screen.getByRole("textbox", { name: /^Unit Price.*row 1$/ }), "2.1");
        expect(screen.getByRole("textbox", { name: /^Amount.*row 1$/ })).toHaveValue("252");
        expect(screen.queryByText(/Enter the amount, or the quantity and the unit price/)).not.toBeInTheDocument();
        const totals = screen.getByRole("region", { name: "Totals" });
        expect(within(totals).getByText(/^Total ·/).closest("div")).toHaveTextContent("$252.00");
        expect(within(totals).getByText(/^In LBP ·/).closest("div")).toHaveTextContent("22,554,000 LBP");

        // the supplier is optional, and sent trimmed when given
        await userEvent.type(screen.getByRole("textbox", { name: "Supplier (optional)" }), "  SIAB Electric ");
        await userEvent.click(screen.getByRole("button", { name: "Save" }));
        await waitFor(() => expect(saved).toBeDefined());
        expect(saved!.supplierName).toBe("SIAB Electric");
        expect(saved!.updatedAt).toBe("2026-11-13T09:00:00Z");
        expect(saved!.content.rows).toEqual([{ quantity: 120, unitPrice: 2.1, discount: null, amount: null, cells: { code: "ALP-6114" } }]);
        expect(await screen.findByRole("button", { name: "Saved" })).toBeDisabled();
    });

    it("adjusts the unit price when an amount is typed over a quantity and price, as the expenses sheet does", async () => {
        renderApp("/execution/supplier-orders/7", tarek, rate, http.get("/api/supplier-orders/7", () => HttpResponse.json(order())));
        await screen.findByRole("heading", { name: /PO-2026-007/ });
        await userEvent.type(screen.getByRole("textbox", { name: /^Quantity.*row 1$/ }), "4");
        await userEvent.keyboard("{Enter}");
        // Enter went on to the unit price
        expect(screen.getByRole("textbox", { name: /^Unit Price.*row 1$/ })).toHaveFocus();
        await userEvent.keyboard("10{Enter}");
        const amount = screen.getByRole("textbox", { name: /^Amount.*row 1$/ });
        expect(amount).toHaveFocus();
        expect(amount).toHaveValue("40");
        // typed over what it shows
        await userEvent.type(amount, "50", { initialSelectionStart: 0, initialSelectionEnd: 2 });
        expect(screen.getByRole("textbox", { name: /^Unit Price.*row 1$/ })).toHaveValue("12.5");
        // blank rows wait below the last one filled
        expect(screen.getByRole("textbox", { name: /^Quantity.*row 4$/ })).toHaveValue("");
    });

    it("renames, adds, moves and removes columns in the header, and keeps quantity, unit price and amount", async () => {
        renderApp("/execution/supplier-orders/7", tarek, rate, http.get("/api/supplier-orders/7", () => HttpResponse.json(order())));
        await screen.findByRole("heading", { name: /PO-2026-007/ });
        const english = () => screen.getAllByRole("textbox", { name: /^Column \d+, English name$/ }).map((i) => (i as HTMLInputElement).value);
        expect(english()).toEqual(["Product Code", "Quantity", "Unit Price", "Amount"]);

        // a fixed column's menu has no Remove
        await userEvent.click(screen.getByRole("button", { name: "Quantity · الكمية column" }));
        expect(screen.getByText("Every order has this column")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Remove column" })).not.toBeInTheDocument();
        await userEvent.keyboard("{Escape}");

        // a new column comes before the quantity, ready to be named where it shows
        await userEvent.click(screen.getByRole("button", { name: "Add a column" }));
        await userEvent.click(screen.getByRole("button", { name: /Text column/ }));
        const name = screen.getByRole("textbox", { name: "Column 2, English name" });
        expect(name).toHaveValue("New column");
        await userEvent.clear(name);
        await userEvent.type(name, "Colour");
        await userEvent.type(screen.getByRole("textbox", { name: "Column 2, Arabic name" }), "اللون");
        expect(english()).toEqual(["Product Code", "Colour", "Quantity", "Unit Price", "Amount"]);

        await userEvent.click(screen.getByRole("button", { name: "Colour · اللون column" }));
        await userEvent.click(screen.getByRole("button", { name: /Move left/ }));
        expect(english()).toEqual(["Colour", "Product Code", "Quantity", "Unit Price", "Amount"]);

        await userEvent.click(screen.getByRole("button", { name: "Product Code · رمز الصنف column" }));
        await userEvent.click(screen.getByRole("button", { name: /Remove column/ }));
        expect(english()).toEqual(["Colour", "Quantity", "Unit Price", "Amount"]);
        expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
    });

    it("asks before removing a column that has values, and removes an empty one at once", async () => {
        const base = order();
        const filled = order({
            content: {
                ...base.content,
                columns: [...base.content.columns, { id: "colour", kind: "text", labelAr: null, labelEn: "Colour", direction: "auto", width: 1.5 }],
                rows: [{ quantity: 2, unitPrice: 3, discount: null, amount: null, cells: { code: "ALP-6114" } }],
            },
        });
        renderApp("/execution/supplier-orders/7", tarek, rate, http.get("/api/supplier-orders/7", () => HttpResponse.json(filled)));
        await screen.findByRole("heading", { name: /PO-2026-007/ });
        const english = () => screen.getAllByRole("textbox", { name: /^Column \d+, English name$/ }).map((i) => (i as HTMLInputElement).value);

        await userEvent.click(screen.getByRole("button", { name: "Product Code · رمز الصنف column" }));
        await userEvent.click(screen.getByRole("button", { name: /Remove column/ }));
        const dialog = await screen.findByRole("dialog");
        expect(dialog).toHaveTextContent("1 row has a value in it");
        await userEvent.click(within(dialog).getByRole("button", { name: "Keep it" }));
        expect(english()).toContain("Product Code");

        await userEvent.click(screen.getByRole("button", { name: "Product Code · رمز الصنف column" }));
        await userEvent.click(screen.getByRole("button", { name: /Remove column/ }));
        await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Remove column" }));
        expect(english()).not.toContain("Product Code");

        // an empty column goes without asking
        await userEvent.click(screen.getByRole("button", { name: "Colour column" }));
        await userEvent.click(screen.getByRole("button", { name: /Remove column/ }));
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
        expect(english()).toEqual(["Quantity", "Unit Price", "Amount"]);
    });

    it("lets a closed project's order be read and printed, not changed", async () => {
        renderApp("/execution/supplier-orders/7", tarek, rate,
            http.get("/api/supplier-orders/7", () => HttpResponse.json(order({ project: closedProject, canEdit: false }))));
        await screen.findByRole("heading", { name: /PO-2026-007/ });
        expect(screen.getByText(/completed or archived/)).toBeInTheDocument();
        expect(screen.getByRole("textbox", { name: "Column 1, English name" })).toBeDisabled();
        expect(screen.getByRole("textbox", { name: "Supplier (optional)" })).toBeDisabled();
        expect(screen.queryByRole("button", { name: /^Save/ })).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Delete this order" })).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Print" })).toBeEnabled();
        expect(screen.getByRole("button", { name: "Download PDF" })).toBeEnabled();
    });
});
