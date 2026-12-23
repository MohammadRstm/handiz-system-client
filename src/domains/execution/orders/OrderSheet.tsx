import { Fragment, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { FieldError } from "@/shared/components/Forms/Field";
import GroupedNumberInput from "@/shared/components/Forms/GroupedNumberInput";
import MenuButton from "@/shared/components/Overlays/MenuButton";
import Modal from "@/shared/components/Overlays/Modal";
import { AMOUNT, BOQ_PERCENT, QUANTITY, UNIT_COST, WHOLE_AMOUNT, type NumberShape } from "@/shared/format/limits";
import type { useFormErrors } from "@/shared/hooks/useFormErrors";
import Icon from "@/shared/icons/Icon";
import { cx } from "@/shared/utils/cx";
import {
    BLANK_ROWS, columnName, isFixed, isSingle, isWorkedOut, KIND_LABELS, MAX_COLUMNS, MAX_ROWS, MAX_WIDTH, MIN_WIDTH, moved, newColumnId, rowAmount, rowDraftUsed, rowOf,
    typeAmount, withBlankRows, type DraftErrors, type RowDraft,
} from "./orderDraft";
import type { ColumnKind, Currency, Direction, OrderColumn } from "./supplierOrdersApi";

type Dir = "next" | "prev" | "up" | "down" | "left" | "right";

type Props = {
    columns: OrderColumn[];
    rows: RowDraft[];
    currency: Currency;
    readOnly: boolean;
    /** What is wrong, keyed as the API keys it: "content.rows[2].amount", "content.columns[1].labelEn". */
    problems: DraftErrors;
    errors: ReturnType<typeof useFormErrors>;
    onColumns: (columns: OrderColumn[], rows?: RowDraft[]) => void;
    onRows: (rows: RowDraft[]) => void;
};

const DIRECTIONS: { value: Direction; label: string }[] = [
    { value: "auto", label: "Either way (by the first letter)" },
    { value: "rtl", label: "Right to left · عربي" },
    { value: "ltr", label: "Left to right" },
];

const numeric = (kind: ColumnKind) => kind !== "text";
const shapeOf = (kind: ColumnKind, currency: Currency): NumberShape | null =>
    kind === "quantity" ? QUANTITY : kind === "unit_price" ? UNIT_COST : kind === "discount" ? BOQ_PERCENT
        : kind === "amount" ? (currency === "LBP" ? WHOLE_AMOUNT : AMOUNT) : null;

function focusCell(root: HTMLElement | null, r: number, c: number) {
    const el = root?.querySelector<HTMLInputElement>(`[data-r="${r}"][data-c="${c}"]`);
    if (!el || el.disabled) return;
    el.focus();
    el.select();
}

/**
 * An order's rows, typed like the BOQ and expenses sheets: Enter goes to the next cell and on to the next row, Shift+Enter
 * back, the arrows between cells, and blank rows are added as the last ones are filled. The columns are changed where
 * they are: their names in the header, the rest from each column's menu, a new one from + and a width by dragging its edge.
 */
export default function OrderSheet({ columns, rows, currency, readOnly, problems, errors, onColumns, onRows }: Props) {
    const wrap = useRef<HTMLDivElement>(null);
    const table = useRef<HTMLTableElement>(null);
    const [dragging, setDragging] = useState<number | null>(null);
    // the widths while an edge is dragged: only the sheet redraws, and the order takes them once the edge is let go
    const [live, setLive] = useState<number[] | null>(null);
    // a column with values in it, waiting for "Remove column" to be confirmed
    const [removing, setRemoving] = useState<{ index: number; filled: number } | null>(null);
    const shown = readOnly ? rows.filter(rowDraftUsed) : rows;
    const widths = live ?? columns.map((c) => c.width);
    const units = widths.reduce((s, w) => s + w, 0) || 1;

    const setRows = (next: RowDraft[]) => onRows(withBlankRows(next).slice(0, MAX_ROWS + BLANK_ROWS));
    const patchRow = (r: number, change: (d: RowDraft) => RowDraft) => setRows(rows.map((d, i) => (i === r ? change(d) : d)));
    const setColumn = (i: number, change: Partial<OrderColumn>) => onColumns(columns.map((c, j) => (j === i ? { ...c, ...change } : c)));

    function addColumn(kind: ColumnKind) {
        const column: OrderColumn = kind === "discount"
            ? { id: newColumnId(columns), kind, labelAr: "% حسم", labelEn: "Discount %", direction: "ltr", width: 1 }
            : { id: newColumnId(columns), kind, labelAr: null, labelEn: kind === "number" ? "Number" : "New column", direction: kind === "number" ? "ltr" : "auto", width: 2 };
        // a new column goes before the quantity, where the paper's own free columns are
        const at = columns.findIndex((c) => c.kind === "quantity");
        const next = [...columns];
        next.splice(kind === "discount" ? columns.findIndex((c) => c.kind === "amount") : at < 0 ? columns.length : at, 0, column);
        onColumns(next);
        // its English name is ready to be typed over
        setTimeout(() => table.current?.querySelector<HTMLInputElement>(`[data-col="${column.id}"]`)?.select(), 0);
    }

    /** A column with values in some rows asks first, saying how many lose one; an empty one goes at once. */
    function askToRemove(i: number) {
        const gone = columns[i];
        const filled = rows.filter((d) => (gone.kind === "discount" ? d.discount.trim() : d.cells[gone.id]?.trim())).length;
        if (filled > 0) setRemoving({ index: i, filled });
        else removeColumn(i);
    }

    function removeColumn(i: number) {
        const gone = columns[i];
        onColumns(columns.filter((_, j) => j !== i), rows.map((d) => {
            const cells = { ...d.cells };
            delete cells[gone.id];
            return gone.kind === "discount" ? { ...d, discount: "", cells } : { ...d, cells };
        }));
    }

    /**
     * Drags the edge between column i and i + 1, following the pointer: what one gains the other gives up, so the table
     * keeps its width. A pixel's worth of width is measured from the two columns themselves.
     */
    function startResize(i: number, e: ReactPointerEvent<HTMLSpanElement>) {
        if (e.button !== 0 || !table.current || readOnly) return;
        e.preventDefault();
        const handle = e.currentTarget;
        handle.setPointerCapture?.(e.pointerId);
        const start = columns.map((c) => c.width);
        const startX = e.clientX, a0 = start[i], pair = a0 + start[i + 1];
        const heads = table.current.querySelectorAll<HTMLTableCellElement>("thead th.po-th");
        const pairPx = (heads[i]?.offsetWidth ?? 0) + (heads[i + 1]?.offsetWidth ?? 0);
        const perPx = pairPx > 0 ? pair / pairPx : 0.02;
        // in a right-to-left page the edge moves the other way
        const sign = getComputedStyle(table.current).direction === "rtl" ? -1 : 1;
        const lo = Math.max(MIN_WIDTH, pair - MAX_WIDTH), hi = Math.min(MAX_WIDTH, pair - MIN_WIDTH);
        let latest = start;
        let frame = 0;
        setDragging(i);
        setLive(start);
        const move = (ev: PointerEvent) => {
            const a = Math.round(Math.min(Math.max(a0 + sign * (ev.clientX - startX) * perPx, lo), hi) * 100) / 100;
            latest = start.map((w, k) => (k === i ? a : k === i + 1 ? Math.round((pair - a) * 100) / 100 : w));
            if (!frame) frame = requestAnimationFrame(() => { frame = 0; setLive(latest); });
        };
        const end = () => {
            handle.removeEventListener("pointermove", move);
            cancelAnimationFrame(frame);
            setDragging(null);
            setLive(null);
            if (latest !== start) onColumns(columns.map((c, k) => ({ ...c, width: latest[k] })));
        };
        handle.addEventListener("pointermove", move);
        handle.addEventListener("pointerup", end, { once: true });
        handle.addEventListener("pointercancel", end, { once: true });
    }

    function nav(r: number, c: number, dir: Dir) {
        const last = columns.length - 1;
        let R = r, C = c;
        if (dir === "next") { if (C < last) C++; else { C = 0; R++; } }
        else if (dir === "prev") { if (C > 0) C--; else if (R > 0) { C = last; R--; } else return; }
        else if (dir === "down") R++;
        else if (dir === "up") { if (R === 0) return; R--; }
        else if (dir === "right") { if (C < last) C++; else return; }
        else if (C > 0) C--;
        else return;
        if (R >= shown.length) {
            if (readOnly) return;
            setRows([...rows, ...withBlankRows([]).slice(0, 1)]);
            setTimeout(() => focusCell(wrap.current, R, C), 0);
            return;
        }
        focusCell(wrap.current, R, C);
    }

    function cellOf(d: RowDraft, r: number, col: OrderColumn, c: number) {
        const n = r + 1;
        const at = `content.rows[${r}]`;
        const key = col.kind === "quantity" ? `${at}.quantity` : col.kind === "unit_price" ? `${at}.unitPrice` : col.kind === "discount" ? `${at}.discount`
            : col.kind === "amount" ? `${at}.amount` : `${at}.cells.${col.id}`;
        const bad = errors.show(key, problems[key]);
        const aria = `${columnName(col)}, row ${n}`;
        const common = {
            className: cx("sh-in", numeric(col.kind) && "mono"), "data-r": r, "data-c": c, "aria-label": aria, "aria-invalid": bad ? true : undefined,
            disabled: readOnly, autoComplete: "off", spellCheck: false, onBlur: errors.touch(key),
            onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => keyNav(e, (dir) => nav(r, c, dir)),
        };
        const row = rowOf(d);
        let input: ReactNode;
        if (col.kind === "quantity") input = <GroupedNumberInput {...common} shape={QUANTITY} value={d.quantity} onChange={(v) => patchRow(r, (x) => ({ ...x, quantity: v }))} />;
        else if (col.kind === "unit_price") input = <GroupedNumberInput {...common} shape={UNIT_COST} value={d.unitPrice} onChange={(v) => patchRow(r, (x) => ({ ...x, unitPrice: v }))} />;
        else if (col.kind === "discount") input = <GroupedNumberInput {...common} shape={BOQ_PERCENT} value={d.discount} onChange={(v) => patchRow(r, (x) => ({ ...x, discount: v }))} />;
        else if (col.kind === "amount") {
            // with a quantity and unit price it shows what they come to; typing over it changes the unit price
            const worked = isWorkedOut(row) ? String(rowAmount(row, currency) ?? "") : d.amount;
            input = <GroupedNumberInput {...common} shape={shapeOf("amount", currency)} value={worked} onChange={(v) => patchRow(r, (x) => typeAmount(x, v))} />;
        } else if (col.kind === "number") {
            input = <GroupedNumberInput {...common} shape={null} signed value={d.cells[col.id] ?? ""} onChange={(v) => patchRow(r, (x) => ({ ...x, cells: { ...x.cells, [col.id]: v } }))} />;
        } else {
            input = <input {...common} dir={col.direction} value={d.cells[col.id] ?? ""} onChange={(e) => patchRow(r, (x) => ({ ...x, cells: { ...x.cells, [col.id]: e.target.value } }))} />;
        }
        return (
            <td key={col.id} className={cx("sh-cell", numeric(col.kind) && "r", col.kind === "amount" && isWorkedOut(row) && "po-worked", bad && "bad")}>
                {input}
            </td>
        );
    }

    const actionsWidth = readOnly ? 0 : 104;
    return (
        <div className="sh-wrap po-sheet" ref={wrap}>
            {/* each step of width is at least a few characters wide: a wide order scrolls sideways rather than crushing its names */}
            <table className={cx("sh", dragging != null && "sh-resizing")} ref={table} aria-label="Items" style={{ minWidth: Math.max(900, 36 + units * 72 + actionsWidth) }}>
                <colgroup>
                    <col style={{ width: 36 }} />
                    {columns.map((c, k) => <col key={c.id} className="po-c" style={{ width: `${(widths[k] / units) * 100}%` }} />)}
                    {!readOnly && <col style={{ width: actionsWidth }} />}
                </colgroup>
                <thead>
                    <tr>
                        <th className="sh-n">#</th>
                        {columns.map((col, i) => (
                            <th key={col.id} className={cx("po-th", numeric(col.kind) && "r")}>
                                <HeaderCell col={col} index={i} count={columns.length} readOnly={readOnly}
                                    bad={errors.show(`content.columns[${i}].labelEn`, problems[`content.columns[${i}].labelEn`])}
                                    onChange={(change) => setColumn(i, change)} onLeave={errors.touch(`content.columns[${i}].labelEn`)}
                                    onMove={(to) => onColumns(moved(columns, i, to))} onRemove={() => askToRemove(i)} />
                                {!readOnly && i < columns.length - 1 && (
                                    <span className={cx("sh-resize", dragging === i && "on")} role="separator" aria-orientation="vertical"
                                        aria-label={`Resize ${columnName(col)}`} title="Drag to make it wider or narrower" onPointerDown={(e) => startResize(i, e)} />
                                )}
                            </th>
                        ))}
                        {!readOnly && (
                            <th className="po-add">
                                {columns.length < MAX_COLUMNS && (
                                    <MenuButton icon="plus" text="Column" label="Add a column" buttonClass="btn btn-sm btn-quiet" align="right" width={200}>
                                        {(close) => (
                                            <>
                                                <button className="pop-item" onClick={() => { addColumn("text"); close(); }}><Icon name="edit" />Text column</button>
                                                <button className="pop-item" onClick={() => { addColumn("number"); close(); }}><Icon name="list" />Number column</button>
                                                {!columns.some((c) => c.kind === "discount") && (
                                                    <button className="pop-item" onClick={() => { addColumn("discount"); close(); }}><Icon name="minus" />Discount % column</button>
                                                )}
                                            </>
                                        )}
                                    </MenuButton>
                                )}
                            </th>
                        )}
                    </tr>
                </thead>
                <tbody>
                    {shown.map((d, r) => {
                        const n = r + 1;
                        const used = rowDraftUsed(d);
                        const said = [...new Set(Object.entries(problems)
                            .filter(([k]) => k.startsWith(`content.rows[${r}].`))
                            .map(([k, m]) => errors.show(k, m)).filter((m): m is string => !!m))];
                        const lastUsed = rows.map(rowDraftUsed).lastIndexOf(true);
                        return (
                            <Fragment key={d.key}>
                                <tr className={cx("sh-row", !used && "sh-blank")}>
                                    <td className="sh-n">{n}</td>
                                    {columns.map((col, c) => cellOf(d, r, col, c))}
                                    {!readOnly && (
                                        <td className="sh-act">
                                            {used && (
                                                <>
                                                    <button type="button" className="icon-btn" style={{ width: 24, height: 24 }} aria-label={`Move row ${n} up`} disabled={r === 0}
                                                        onClick={() => setRows(moved(rows, r, r - 1))}><Icon name="arrowUp" /></button>
                                                    <button type="button" className="icon-btn" style={{ width: 24, height: 24 }} aria-label={`Move row ${n} down`} disabled={r >= lastUsed}
                                                        onClick={() => setRows(moved(rows, r, r + 1))}><Icon name="arrowDown" /></button>
                                                    <DeleteButton n={n} onDelete={() => setRows(rows.filter((_, j) => j !== r))} />
                                                </>
                                            )}
                                        </td>
                                    )}
                                </tr>
                                {said.length > 0 && (
                                    <tr className="sh-err">
                                        <td colSpan={columns.length + (readOnly ? 1 : 2)} style={{ padding: "4px 12px", height: "auto" }}>
                                            {said.map((m) => <FieldError key={m} message={`Row ${n}: ${m}`} />)}
                                        </td>
                                    </tr>
                                )}
                            </Fragment>
                        );
                    })}
                </tbody>
            </table>
            {removing && (
                <Modal title={`Remove the ${columnName(columns[removing.index])} column?`} size="md" onClose={() => setRemoving(null)}
                    sub={`${removing.filled} ${removing.filled === 1 ? "row has a value" : "rows have values"} in it, which go with the column. Nothing is lost until you save the order.`}
                    foot={<>
                        <span className="grow" />
                        <button className="btn" onClick={() => setRemoving(null)}>Keep it</button>
                        <button className="btn btn-danger" onClick={() => { removeColumn(removing.index); setRemoving(null); }}>Remove column</button>
                    </>}>
                    <p className="muted">To keep the values, move them to another column first, or leave the column and rename it.</p>
                </Modal>
            )}
        </div>
    );
}

type HeaderProps = {
    col: OrderColumn;
    index: number;
    count: number;
    readOnly: boolean;
    bad?: string;
    onChange: (change: Partial<OrderColumn>) => void;
    onLeave: () => void;
    onMove: (to: number) => void;
    onRemove: () => void;
};

/** A column's two names, typed where they show, and its menu: how it reads, what it holds, where it goes, removing it. */
function HeaderCell({ col, index, count, readOnly, bad, onChange, onLeave, onMove, onRemove }: HeaderProps) {
    const n = index + 1;
    return (
        <div className={cx("po-head", bad && "bad")} title={bad}>
            <div className="po-names">
                <input className="po-hin" dir="rtl" lang="ar" value={col.labelAr ?? ""} placeholder="بالعربية" disabled={readOnly}
                    aria-label={`Column ${n}, Arabic name`} onChange={(e) => onChange({ labelAr: e.target.value })} onBlur={onLeave} />
                <input className="po-hin po-hin-en" value={col.labelEn ?? ""} placeholder="English" disabled={readOnly} data-col={col.id}
                    aria-label={`Column ${n}, English name`} aria-invalid={bad ? true : undefined} onChange={(e) => onChange({ labelEn: e.target.value })} onBlur={onLeave} />
            </div>
            {!readOnly && (
                <MenuButton icon="dots" label={`${columnName(col)} column`} buttonClass="icon-btn po-col-menu" align="right" width={230}>
                    {(close) => (
                        <>
                            <div className="pop-label">Text runs</div>
                            {DIRECTIONS.map((d) => (
                                <button key={d.value} className={cx("pop-item", col.direction === d.value && "on")} onClick={() => { onChange({ direction: d.value }); close(); }}>
                                    {d.label}{col.direction === d.value && <Icon name="check" className="chk" />}
                                </button>
                            ))}
                            {!isSingle(col.kind) && (
                                <>
                                    <div className="pop-label">Holds</div>
                                    {(["text", "number"] as const).map((k) => (
                                        <button key={k} className={cx("pop-item", col.kind === k && "on")} onClick={() => { onChange({ kind: k }); close(); }}>
                                            {KIND_LABELS[k]}{col.kind === k && <Icon name="check" className="chk" />}
                                        </button>
                                    ))}
                                </>
                            )}
                            <div className="pop-label">Column</div>
                            <button className="pop-item" disabled={index === 0} onClick={() => { onMove(index - 1); close(); }}><Icon name="chevronLeft" />Move left</button>
                            <button className="pop-item" disabled={index === count - 1} onClick={() => { onMove(index + 1); close(); }}><Icon name="chevronRight" />Move right</button>
                            {isFixed(col.kind)
                                ? <div className="pop-item muted" aria-disabled="true"><Icon name="lock" />Every order has this column</div>
                                : <button className="pop-item po-danger" onClick={() => { onRemove(); close(); }}><Icon name="trash" />Remove column</button>}
                        </>
                    )}
                </MenuButton>
            )}
        </div>
    );
}

function DeleteButton({ n, onDelete }: { n: number; onDelete: () => void }) {
    const [armed, setArmed] = useState(false);
    return armed
        ? <button type="button" className="sh-del armed" onClick={onDelete} onBlur={() => setArmed(false)} title="Click again to remove">Remove?</button>
        : <button type="button" className="sh-del" aria-label={`Remove row ${n}`} title="Remove" onClick={() => setArmed(true)}><Icon name="trash" /></button>;
}

/** Enter, the arrows and Shift+Enter move between cells; ← → only once the caret is at the edge of the text. */
function keyNav(e: KeyboardEvent<HTMLInputElement>, onNav: (dir: Dir) => void) {
    const k = e.key;
    if (k === "Enter") { e.preventDefault(); onNav(e.shiftKey ? "prev" : "next"); }
    else if (k === "ArrowDown" || k === "ArrowUp") { e.preventDefault(); onNav(k === "ArrowDown" ? "down" : "up"); }
    else if ((k === "ArrowRight" || k === "ArrowLeft") && !e.shiftKey) {
        const el = e.currentTarget, len = el.value.length, a = el.selectionStart ?? 0, b = el.selectionEnd ?? 0;
        const whole = a === 0 && b === len;
        // in a right-to-left cell the arrows move the other way along the text
        const rtl = getComputedStyle(el).direction === "rtl";
        const forward = (k === "ArrowRight") !== rtl;
        if (forward ? whole || a === len : whole || b === 0) {
            e.preventDefault();
            onNav(k === "ArrowRight" ? "right" : "left");
        }
    }
}
