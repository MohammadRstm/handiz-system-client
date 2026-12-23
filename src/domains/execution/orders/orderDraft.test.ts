import { describe, expect, it } from "vitest";
import { BLANK_ROWS, blankRow, blankRowDraft, converted, draftErrors, forSave, moved, newColumnId, rowAmount, rowDraftOf, rowOf, totalsOf, typeAmount, withBlankRows } from "./orderDraft";
import type { OrderContent, OrderRow } from "./supplierOrdersApi";

const row = (r: Partial<OrderRow>): OrderRow => ({ ...blankRow(), ...r });
const columns: OrderContent["columns"] = [
    { id: "code", kind: "text", labelAr: "رمز الصنف", labelEn: "Product Code", direction: "ltr", width: 2 },
    { id: "box", kind: "number", labelAr: "صندوق", labelEn: "Box", direction: "ltr", width: 1 },
    { id: "quantity", kind: "quantity", labelAr: "الكمية", labelEn: "Quantity", direction: "ltr", width: 1 },
    { id: "unit_price", kind: "unit_price", labelAr: null, labelEn: "Unit Price", direction: "ltr", width: 1 },
    { id: "amount", kind: "amount", labelAr: "المبلغ", labelEn: null, direction: "ltr", width: 2 },
];
const content = (rows: OrderRow[], extra: Partial<OrderContent> = {}): OrderContent => ({ fields: [], columns, rows, tax: 0, discount: 0, note: null, ...extra });

describe("an order being edited", () => {
    it("works out a row's amount as the API does, or keeps the one typed in", () => {
        expect(rowAmount(row({ quantity: 120, unitPrice: 2.1 }), "USD")).toBe(252);
        expect(rowAmount(row({ quantity: 3, unitPrice: 0.335 }), "USD")).toBe(1.01);
        expect(rowAmount(row({ quantity: 182, unitPrice: 1.25, discount: 10 }), "USD")).toBe(204.75);
        expect(rowAmount(row({ quantity: 3, unitPrice: 1000.5 }), "LBP")).toBe(3002);
        expect(rowAmount(row({ quantity: 4, amount: 99 }), "USD")).toBe(99);
        expect(rowAmount(row({}), "USD")).toBeNull();
    });

    it("adds the quantities and amounts, then the tax less the discount, and shows the other currency at the rate", () => {
        const totals = totalsOf(content([row({ quantity: 120, unitPrice: 2.1 }), row({ quantity: 182, unitPrice: 1.25 }), row({ quantity: 47, amount: 399.5 })], { tax: 12, discount: 2 }), "USD");
        expect(totals).toEqual({ rows: 3, itemCount: 349, sum: 879, tax: 12, discount: 2, total: 889 });
        expect(converted(879, "USD", 89_500)).toBe(78_670_500);
        expect(converted(78_670_500, "LBP", 89_500)).toBe(879);
        expect(converted(879, "USD", null)).toBeNull();
    });

    it("names what is wrong where it is, as the API does", () => {
        const errors = draftErrors(content([
            row({ quantity: 2 }),
            row({ amount: 5, discount: 140, cells: { box: "two" } }),
            blankRow(),
        ], { columns: [...columns, { id: "x", kind: "text", labelAr: " ", labelEn: "", direction: "auto", width: 1 }], discount: 10 }));
        expect(errors).toMatchObject({
            "content.rows[0].amount": "Enter the amount, or the quantity and the unit price.",
            "content.rows[1].discount": "The discount is 0 to 100%.",
            "content.rows[1].cells.box": "Enter a number.",
            "content.columns[5].labelEn": "Name the column in Arabic or English.",
            "content.discount": "The discount can't be more than the sum and the tax.",
        });
        // an empty row is left out, never refused
        expect(Object.keys(errors).some((k) => k.startsWith("content.rows[2]"))).toBe(false);
    });

    it("sends no empty rows and numbers without their commas", () => {
        const sent = forSave(content([blankRow(), row({ amount: 1, cells: { box: "1,200", code: "A,B" } })]));
        expect(sent.rows).toEqual([row({ amount: 1, cells: { box: "1200", code: "A,B" } })]);
    });

    it("moves items and gives new columns their own key", () => {
        expect(moved(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
        expect(moved(["a", "b"], 0, -1)).toEqual(["a", "b"]);
        expect(newColumnId([...columns, { ...columns[0], id: "col1" }])).toBe("col2");
    });

    it("keeps rows as typed, with blank ones to fill after the last used row", () => {
        const typed = { ...blankRowDraft(), quantity: "12.", unitPrice: "3", cells: { code: "A", box: "" } };
        expect(rowOf(typed)).toEqual(row({ quantity: 12, unitPrice: 3, cells: { code: "A" } }));
        expect(rowOf(rowDraftOf(row({ quantity: 2, amount: 7.5, cells: { code: "B" } })))).toEqual(row({ quantity: 2, amount: 7.5, cells: { code: "B" } }));
        const rows = withBlankRows([typed]);
        expect(rows).toHaveLength(1 + BLANK_ROWS);
        expect(withBlankRows(rows)).toBe(rows);
    });

    it("turns an amount typed over a quantity and price into the unit price, and keeps it as the amount otherwise", () => {
        const priced = { ...blankRowDraft(), quantity: "4", unitPrice: "10" };
        expect(typeAmount(priced, "50")).toMatchObject({ quantity: "4", unitPrice: "12.5", amount: "" });
        expect(typeAmount({ ...priced, discount: "50" }, "50")).toMatchObject({ unitPrice: "25" });
        expect(typeAmount(priced, "")).toMatchObject({ unitPrice: "", amount: "" });
        expect(typeAmount({ ...blankRowDraft(), quantity: "4" }, "50")).toMatchObject({ quantity: "4", unitPrice: "", amount: "50" });
    });
});
