import type { ColumnKind, Currency, OrderColumn, OrderContent, OrderRow } from "./supplierOrdersApi";

/*
 * An order being edited. Like the BOQ editor (boqDraft.ts), it works out a row's amount and the totals as they are
 * typed, with the API's formulas (SupplierOrderRules), so the person sees them live; the save keeps the API's own.
 * The checks follow the API's validator (SupplierOrderContentCheck), keyed by the same paths, so its errors and these
 * show in the same places.
 */

export const MAX_COLUMNS = 20;
export const MAX_FIELDS = 20;
export const MAX_ROWS = 500;
export const MAX_LABEL = 80;
export const MAX_FIELD_VALUE = 300;
export const MAX_CELL = 500;
export const MAX_NOTE = 2000;
export const MAX_SUPPLIER = 200;
/** A column's share of the table's width, as the API keeps it: any share in between, to two decimals. */
export const MIN_WIDTH = 0.5;
export const MAX_WIDTH = 12;
export const MAX_AMOUNT = 999_999_999_999;

/** Every order has one of each: they can be renamed and moved, never removed. */
export const FIXED_KINDS: ColumnKind[] = ["quantity", "unit_price", "amount"];
export const isFixed = (kind: ColumnKind) => FIXED_KINDS.includes(kind);
/** Kinds an order has at most one column of. */
export const isSingle = (kind: ColumnKind) => kind !== "text" && kind !== "number";

export const KIND_LABELS: Record<ColumnKind, string> = {
    text: "Text", number: "Number", quantity: "Quantity", unit_price: "Unit price", discount: "Discount %", amount: "Amount",
};

const decimals = (currency: Currency) => (currency === "LBP" ? 0 : 2);

/** Rounds half away from zero, as the API does. */
function round(value: number, places: number): number {
    const factor = 10 ** places;
    return Math.sign(value) * Math.round(Math.abs(value) * factor + Number.EPSILON * factor) / factor;
}

/** Quantity × unit price less the row's discount when both are given; otherwise the amount typed in. */
export function rowAmount(row: OrderRow, currency: Currency): number | null {
    if (row.quantity != null && row.unitPrice != null) {
        return round(row.quantity * row.unitPrice * (1 - (row.discount ?? 0) / 100), decimals(currency));
    }
    return row.amount;
}

/** True when the row's amount is worked out, so its amount box is read-only. */
export const isWorkedOut = (row: OrderRow) => row.quantity != null && row.unitPrice != null;

export function totalsOf(content: OrderContent, currency: Currency) {
    const sum = content.rows.reduce((s, r) => s + (rowAmount(r, currency) ?? 0), 0);
    const itemCount = content.rows.reduce((s, r) => s + (r.quantity ?? 0), 0);
    return { rows: content.rows.length, itemCount, sum, tax: content.tax, discount: content.discount, total: sum + content.tax - content.discount };
}

/** The total in the other currency at the rate, or null without one. */
export function converted(total: number, currency: Currency, lbpPerUsd: number | null | undefined): number | null {
    if (!lbpPerUsd || lbpPerUsd <= 0) return null;
    return currency === "LBP" ? round(total / lbpPerUsd, 2) : round(total * lbpPerUsd, 0);
}

export const otherCurrency = (currency: Currency): Currency => (currency === "LBP" ? "USD" : "LBP");

export const blankRow = (): OrderRow => ({ quantity: null, unitPrice: null, discount: null, amount: null, cells: {} });

/** A row with nothing in it at all, which the save leaves out rather than refuse. */
export const isEmptyRow = (row: OrderRow) =>
    row.quantity == null && row.unitPrice == null && row.discount == null && row.amount == null && Object.values(row.cells).every((v) => !v?.trim());

/** A key for a new column, unlike the others. */
export function newColumnId(columns: OrderColumn[]): string {
    for (let i = 1; ; i++) {
        const id = `col${i}`;
        if (!columns.some((c) => c.id === id)) return id;
    }
}

/** The list with the item at `from` moved to `to`. */
export function moved<T>(list: T[], from: number, to: number): T[] {
    if (to < 0 || to >= list.length || from === to) return list;
    const copy = [...list];
    const [item] = copy.splice(from, 1);
    copy.splice(to, 0, item);
    return copy;
}

/** The column's name as the person reads it: both names, or the one it has. */
export const columnName = (c: { labelAr: string | null; labelEn: string | null }) =>
    [c.labelEn?.trim(), c.labelAr?.trim()].filter(Boolean).join(" · ") || "Unnamed";

const blank = (s: string | null | undefined) => !s?.trim();
const tooLong = (s: string | null | undefined, max: number) => (s?.trim().length ?? 0) > max;

export type DraftErrors = Record<string, string>;

/** What is wrong with the order, by where it is: "content.rows[2].amount", "content.columns[1].labelEn", … */
export function draftErrors(content: OrderContent): DraftErrors {
    const errors: DraftErrors = {};
    const add = (at: string, message: string) => { errors[at] ??= message; };

    if (content.columns.length === 0 || content.columns.length > MAX_COLUMNS) add("content.columns", `An order has 1 to ${MAX_COLUMNS} columns.`);
    content.columns.forEach((c, i) => {
        if (blank(c.labelAr) && blank(c.labelEn)) add(`content.columns[${i}].labelEn`, "Name the column in Arabic or English.");
        else if (tooLong(c.labelAr, MAX_LABEL) || tooLong(c.labelEn, MAX_LABEL)) add(`content.columns[${i}].labelEn`, `A name is at most ${MAX_LABEL} characters.`);
    });
    content.fields.forEach((f, i) => {
        if (blank(f.labelAr) && blank(f.labelEn)) add(`content.fields[${i}].labelEn`, "Name the field in Arabic or English.");
        else if (tooLong(f.labelAr, MAX_LABEL) || tooLong(f.labelEn, MAX_LABEL)) add(`content.fields[${i}].labelEn`, `A name is at most ${MAX_LABEL} characters.`);
        if (tooLong(f.value, MAX_FIELD_VALUE)) add(`content.fields[${i}].value`, `At most ${MAX_FIELD_VALUE} characters.`);
    });
    if (content.rows.length > MAX_ROWS) add("content.rows", `An order has at most ${MAX_ROWS} rows.`);
    const numberColumns = content.columns.filter((c) => c.kind === "number");
    content.rows.forEach((r, i) => {
        if (isEmptyRow(r)) return;
        const at = `content.rows[${i}]`;
        if (r.discount != null && (r.discount < 0 || r.discount > 100)) add(`${at}.discount`, "The discount is 0 to 100%.");
        if (!isWorkedOut(r) && r.amount == null) add(`${at}.amount`, "Enter the amount, or the quantity and the unit price.");
        for (const c of numberColumns) {
            const v = r.cells[c.id]?.trim();
            if (v && !/^-?\d+(\.\d+)?$/.test(v.replace(/,/g, ""))) add(`${at}.cells.${c.id}`, "Enter a number.");
        }
        content.columns.filter((c) => !isSingle(c.kind)).forEach((c) => {
            if (tooLong(r.cells[c.id], MAX_CELL)) add(`${at}.cells.${c.id}`, `At most ${MAX_CELL} characters.`);
        });
    });
    if (tooLong(content.note, MAX_NOTE)) add("content.note", `At most ${MAX_NOTE} characters.`);
    const total = totalsOf({ ...content, rows: content.rows.filter((r) => !isEmptyRow(r)) }, "USD").total;
    if (total < 0) add("content.discount", "The discount can't be more than the sum and the tax.");
    if (total > MAX_AMOUNT) add("content", "The order's total is too large.");
    return errors;
}

/** The content as it is sent: rows with nothing in them left out, number cells without their commas. */
export function forSave(content: OrderContent): OrderContent {
    const numberIds = new Set(content.columns.filter((c) => c.kind === "number").map((c) => c.id));
    return {
        ...content,
        rows: content.rows.filter((r) => !isEmptyRow(r)).map((r) => ({
            ...r,
            cells: Object.fromEntries(Object.entries(r.cells).map(([k, v]) => [k, numberIds.has(k) && v ? v.replace(/,/g, "") : v])),
        })),
    };
}

/*
 * The sheet keeps each row as typed, like the BOQ editor's lines: numbers are text until they are read, so "12."
 * stays while it is typed. A row becomes an OrderRow for the figures and the save.
 */

export type RowDraft = { key: string; quantity: string; unitPrice: string; discount: string; amount: string; cells: Record<string, string> };

let nextKey = 0;
const newKey = () => `r${++nextKey}`;

export const blankRowDraft = (): RowDraft => ({ key: newKey(), quantity: "", unitPrice: "", discount: "", amount: "", cells: {} });

const text = (n: number | null | undefined) => (n == null ? "" : String(n));
const num = (s: string) => (s.trim() === "" || Number.isNaN(Number(s)) ? null : Number(s));

export function rowDraftOf(row: OrderRow): RowDraft {
    return {
        key: newKey(),
        quantity: text(row.quantity), unitPrice: text(row.unitPrice), discount: text(row.discount), amount: text(row.amount),
        cells: Object.fromEntries(Object.entries(row.cells ?? {}).map(([k, v]) => [k, v ?? ""])),
    };
}

export function rowOf(d: RowDraft): OrderRow {
    return {
        quantity: num(d.quantity), unitPrice: num(d.unitPrice), discount: num(d.discount), amount: num(d.amount),
        cells: Object.fromEntries(Object.entries(d.cells).filter(([, v]) => v.trim() !== "")),
    };
}

export const rowDraftUsed = (d: RowDraft) => !isEmptyRow(rowOf(d));

/** The sheet always ends with blank rows to type into: this many, at least. */
export const BLANK_ROWS = 3;

/** The rows with enough blank ones after the last used one. */
export function withBlankRows(rows: RowDraft[]): RowDraft[] {
    let trailing = 0;
    for (let i = rows.length - 1; i >= 0 && !rowDraftUsed(rows[i]); i--) trailing++;
    return trailing >= BLANK_ROWS ? rows : [...rows, ...Array.from({ length: BLANK_ROWS - trailing }, blankRowDraft)];
}

/**
 * An Amount typed over a quantity and unit price changes the unit price to match, as the expenses sheet does;
 * without them, it is the row's amount.
 */
export function typeAmount(d: RowDraft, typed: string): RowDraft {
    const q = num(d.quantity), p = num(d.unitPrice), a = num(typed);
    if (q != null && p != null && q !== 0) {
        if (a == null) return { ...d, unitPrice: "", amount: "" };
        const factor = q * (1 - (num(d.discount) ?? 0) / 100);
        return factor === 0 ? d : { ...d, unitPrice: String(round(a / factor, 4)), amount: "" };
    }
    return { ...d, amount: typed };
}
