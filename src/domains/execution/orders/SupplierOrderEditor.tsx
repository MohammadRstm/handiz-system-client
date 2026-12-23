import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { downloadFile, printFile } from "@/api/download";
import { isStatus, toApiError } from "@/api/errors";
import { loadFailed } from "@/api/queryState";
import { PageHead } from "@/shared/components/Data/Panel";
import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { toast } from "@/shared/components/Feedback/toast";
import AutoGrowTextarea from "@/shared/components/Forms/AutoGrowTextarea";
import DateInput from "@/shared/components/Forms/DateInput";
import { FieldError } from "@/shared/components/Forms/Field";
import NumberField from "@/shared/components/Forms/NumberField";
import Select from "@/shared/components/Forms/Select";
import Modal from "@/shared/components/Overlays/Modal";
import { AMOUNT, BOQ_PERCENT, QUANTITY, UNIT_COST, WHOLE_AMOUNT, type NumberShape } from "@/shared/format/limits";
import { exact } from "@/shared/format/money";
import { fmtDateY, fmtNumber } from "@/shared/format/time";
import { useFormErrors } from "@/shared/hooks/useFormErrors";
import Icon from "@/shared/icons/Icon";
import { cx } from "@/shared/utils/cx";
import {
    blankRow, columnName, converted, draftErrors, forSave, isFixed, isWorkedOut, KIND_LABELS, MAX_COLUMNS, MAX_FIELDS, MAX_ROWS, MAX_WIDTH,
    moved, newColumnId, otherCurrency, rowAmount, totalsOf,
} from "./orderDraft";
import {
    orderPdfUrl, useDeleteSupplierOrder, useDuplicateSupplierOrder, useLbpRate, useSaveSupplierOrder, useSupplierOrder,
    type Currency, type Direction, type OrderColumn, type OrderContent, type OrderRow, type SupplierOrder,
} from "./supplierOrdersApi";

const LIST = "/execution/supplier-orders";

const DIRECTIONS = [
    { value: "auto", label: "Auto" },
    { value: "rtl", label: "Right to left (عربي)" },
    { value: "ltr", label: "Left to right" },
];

/** The order at /supplier-orders/:id. */
export function SupplierOrderPage() {
    const id = Number(useParams().id);
    const order = useSupplierOrder(id);
    if (loadFailed(order)) {
        return <div className="page"><LoadError error={order.error} retry={() => order.refetch()} what="the order" /></div>;
    }
    if (!order.data) return <div className="page"><SkeletonLines lines={8} /></div>;
    return <OrderEditor key={order.data.id} order={order.data} />;
}

type Draft = { supplierName: string; currency: Currency; orderDate: string; content: OrderContent };

const draftOf = (o: SupplierOrder): Draft => ({ supplierName: o.supplierName, currency: o.currency as Currency, orderDate: o.orderDate, content: o.content });

/**
 * One order, edited in place and saved whole. Amounts and totals follow the typing (orderDraft.ts); the PDF, the
 * amount in words and the saved figures are the API's.
 */
function OrderEditor({ order: initial }: { order: SupplierOrder }) {
    const navigate = useNavigate();
    const [saved, setSaved] = useState(initial);
    const [draft, setDraft] = useState<Draft>(() => draftOf(initial));
    const [editingColumns, setEditingColumns] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const save = useSaveSupplierOrder(saved.id);
    const duplicate = useDuplicateSupplierOrder();
    const rate = useLbpRate(draft.orderDate);
    const errors = useFormErrors();
    const editable = saved.canEdit;
    const dirty = useMemo(() => JSON.stringify(draftOf(saved)) !== JSON.stringify(draft), [saved, draft]);
    const problems = useMemo(() => draftErrors(draft.supplierName, draft.content), [draft]);
    const apiErrors = save.error ? toApiError(save.error).fieldErrors : {};
    const conflict = save.error != null && isStatus(save.error, 409);
    const show = (at: string) => errors.show(at, problems[at]) ?? (dirty ? undefined : apiErrors[at]);

    // a page left with unsaved changes asks first
    useEffect(() => {
        if (!dirty) return;
        const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [dirty]);

    const setContent = (change: (c: OrderContent) => OrderContent) => setDraft((d) => ({ ...d, content: change(d.content) }));

    /** Saves when there are changes; answers the order as saved, or null when it couldn't be. */
    async function saveNow(): Promise<SupplierOrder | null> {
        if (!dirty) return saved;
        if (Object.keys(problems).length) { errors.tried(); return null; }
        try {
            const next = await save.mutateAsync({ ...draft, supplierName: draft.supplierName.trim(), content: forSave(draft.content), updatedAt: saved.updatedAt });
            setSaved(next);
            setDraft(draftOf(next));
            return next;
        } catch {
            return null; // the error shows above the order
        }
    }

    async function onSave() {
        const next = await saveNow();
        if (next) toast({ text: "Order saved", sub: next.number, icon: "checkCircle" });
    }

    /** The PDF is the saved order, so changes are saved first. */
    async function withPdf(action: "print" | "download") {
        const current = await saveNow();
        if (!current) return;
        const name = `${current.number.toLowerCase()}.pdf`;
        try {
            if (action === "print") await printFile(orderPdfUrl(current.id), undefined, name);
            else await downloadFile(orderPdfUrl(current.id), name);
        } catch (e) {
            toast({ text: "The PDF couldn't be made", sub: toApiError(e).message, icon: "alert" });
        }
    }

    function onDuplicate() {
        duplicate.mutate(saved.id, {
            onSuccess: (copy) => { toast({ text: "Order copied", sub: copy.number, icon: "checkCircle" }); navigate(`${LIST}/${copy.id}`); },
            onError: (e) => toast({ text: "The order couldn't be copied", sub: toApiError(e).message, icon: "alert" }),
        });
    }

    const totals = totalsOf(draft.content, draft.currency);
    const other = converted(totals.total, draft.currency, rate.data?.lbpPerUsd);
    const fmt = (n: number, currency: Currency = draft.currency) => exact(n, currency, { cents: true, twoDecimals: currency === "USD" });

    return (
        <div className="page po-editor">
            <PageHead
                crumbs={<Link to={LIST}>Supplier orders</Link>}
                title={<><span className="mono">{saved.number}</span>{draft.supplierName.trim() && <span dir="auto"> · {draft.supplierName.trim()}</span>}</>}
                sub={<>{saved.project.title} · {saved.project.code} · by {saved.createdBy.name}{dirty ? " · Unsaved changes" : ` · Saved ${fmtDateY(saved.updatedAt)}`}</>}
                actions={<div className="row wrap" style={{ gap: 8 }}>
                    <button className="btn" onClick={() => void withPdf("print")} disabled={save.isPending}><Icon name="print" />Print</button>
                    <button className="btn" onClick={() => void withPdf("download")} disabled={save.isPending}><Icon name="download" />Download PDF</button>
                    {editable && <button className="btn" onClick={onDuplicate} disabled={duplicate.isPending}><Icon name="file" />Duplicate</button>}
                    {editable && <button className="btn btn-quiet" onClick={() => setDeleting(true)} aria-label="Delete this order"><Icon name="trash" /></button>}
                    {editable && <button className="btn btn-primary" onClick={() => void onSave()} disabled={save.isPending || !dirty}>{save.isPending ? "Saving…" : dirty ? "Save" : "Saved"}</button>}
                </div>} />

            {!editable && (
                <div className="panel po-note" role="status"><Icon name="lock" />{saved.project.isOpen ? "This order is someone else's: you can read and print it." : "This project is completed or archived, so its orders are closed. You can still read and print them."}</div>
            )}
            {save.error != null && (
                <div className="panel po-note po-note-err" role="alert">
                    <Icon name="alert" /><span className="grow"><ErrorMessage error={save.error} /></span>
                    {conflict && <button className="btn btn-sm" onClick={() => window.location.reload()}>Reload</button>}
                </div>
            )}

            <fieldset className="po-fieldset" disabled={!editable}>
                <section className="panel" aria-labelledby="po-details">
                    <div className="panel-head"><div className="panel-title" id="po-details">Order</div></div>
                    <div className="panel-body po-grid">
                        <div className="field">
                            <label className="label" htmlFor="po-supplier">Supplier</label>
                            <input id="po-supplier" className="input" dir="auto" value={draft.supplierName} onBlur={errors.touch("supplierName")}
                                onChange={(e) => setDraft((d) => ({ ...d, supplierName: e.target.value }))} aria-describedby="po-supplier-err" />
                            <span id="po-supplier-err"><FieldError message={show("supplierName")} /></span>
                        </div>
                        <div className="field">
                            <label className="label" htmlFor="po-currency">Currency</label>
                            <Select id="po-currency" value={draft.currency} onChange={(v) => setDraft((d) => ({ ...d, currency: v as Currency }))} disabled={!editable}
                                options={[{ value: "USD", label: "US dollars (USD)" }, { value: "LBP", label: "Lebanese pounds (LBP)" }]} />
                        </div>
                        <div className="field">
                            <label className="label" htmlFor="po-date">Date</label>
                            <DateInput id="po-date" className="input" value={draft.orderDate} onChange={(v) => v && setDraft((d) => ({ ...d, orderDate: v }))} disabled={!editable} />
                        </div>
                        <div className="field">
                            <span className="label">Project</span>
                            <div className="po-static">{saved.project.title}<span className="muted"> · {saved.project.code}</span></div>
                        </div>
                    </div>
                </section>

                <FieldsPanel content={draft.content} setContent={setContent} show={show} touch={errors.touch} />

                <section className="panel mt" aria-labelledby="po-items">
                    <div className="panel-head">
                        <div className="grow"><div className="panel-title" id="po-items">Items</div><div className="panel-sub">{totals.rows} {totals.rows === 1 ? "row" : "rows"}</div></div>
                        <button type="button" className="btn btn-sm" onClick={() => setEditingColumns((v) => !v)} aria-expanded={editingColumns}>
                            <Icon name="settings" />{editingColumns ? "Done with columns" : "Columns"}
                        </button>
                    </div>
                    {editingColumns && <ColumnsEditor content={draft.content} setContent={setContent} show={show} />}
                    <FieldError message={show("content.columns")} />
                    <ItemsTable content={draft.content} currency={draft.currency} setContent={setContent} show={show} touch={errors.touch} />
                    <div className="panel-body">
                        <button type="button" className="btn btn-sm" onClick={() => setContent((c) => ({ ...c, rows: [...c.rows, blankRow()] }))}
                            disabled={draft.content.rows.length >= MAX_ROWS}><Icon name="plus" />Add row</button>
                        <FieldError message={show("content.rows")} />
                    </div>
                </section>

                <section className="panel mt" aria-labelledby="po-totals">
                    <div className="panel-head"><div className="panel-title" id="po-totals">Totals</div></div>
                    <div className="panel-body po-totals-wrap">
                        <div className="po-note-field">
                            <label className="label" htmlFor="po-note">Note</label>
                            <AutoGrowTextarea id="po-note" className="input" dir="auto" minRows={3} maxRows={10} value={draft.content.note ?? ""}
                                onChange={(e) => setContent((c) => ({ ...c, note: e.target.value }))} onBlur={errors.touch("content.note")} placeholder="Printed under the totals" />
                            <FieldError message={show("content.note")} />
                        </div>
                        <dl className="po-totals">
                            <TotalLine en="Item count" ar="عدد الأصناف" value={fmtNumber(totals.itemCount)} />
                            <TotalLine en="Sum" ar="المجموع" value={fmt(totals.sum)} />
                            <div className="po-total-line">
                                <dt><label htmlFor="po-tax">Tax · <span dir="rtl">الضريبة</span></label></dt>
                                <dd><Num id="po-tax" value={draft.content.tax} shape={draft.currency === "LBP" ? WHOLE_AMOUNT : AMOUNT} zero
                                    onChange={(v) => setContent((c) => ({ ...c, tax: v ?? 0 }))} /></dd>
                            </div>
                            <div className="po-total-line">
                                <dt><label htmlFor="po-discount">Discount · <span dir="rtl">الحسم</span></label></dt>
                                <dd><Num id="po-discount" value={draft.content.discount} shape={draft.currency === "LBP" ? WHOLE_AMOUNT : AMOUNT} zero
                                    onChange={(v) => setContent((c) => ({ ...c, discount: v ?? 0 }))} />
                                    <FieldError message={show("content.discount")} /></dd>
                            </div>
                            <TotalLine en="Total" ar="الإجمالي" value={fmt(totals.total)} strong />
                            <TotalLine en={`In ${otherCurrency(draft.currency)}`} ar={draft.currency === "LBP" ? "بالدولار" : "بالليرة"}
                                value={other != null ? fmt(other, otherCurrency(draft.currency)) : "No rate for this date"}
                                hint={rate.data?.lbpPerUsd ? `At ${fmtNumber(rate.data.lbpPerUsd)} LBP per dollar, the company's rate from ${fmtDateY(rate.data.effectiveFrom!)}` : undefined} />
                        </dl>
                    </div>
                    <div className="panel-body po-words">
                        <div className="label">Amount in words{dirty && <span className="muted"> · as last saved</span>}</div>
                        <p dir="rtl" lang="ar">{saved.amountInWords.arabic}</p>
                        <p dir="ltr">{saved.amountInWords.english}</p>
                    </div>
                </section>
            </fieldset>

            {deleting && <DeleteOrderModal order={saved} onClose={() => setDeleting(false)} onDeleted={() => navigate(LIST)} />}
        </div>
    );
}

type Show = (at: string) => string | undefined;
type SetContent = (change: (c: OrderContent) => OrderContent) => void;

function TotalLine({ en, ar, value, strong, hint }: { en: string; ar: string; value: string; strong?: boolean; hint?: string }) {
    return (
        <div className={cx("po-total-line", strong && "strong")}>
            <dt>{en} · <span dir="rtl">{ar}</span></dt>
            <dd className="mono">{value}{hint && <div className="hint">{hint}</div>}</dd>
        </div>
    );
}

/** A number box that hands up a number, or null when it is emptied (or 0 for `zero` boxes, which always have one). */
function Num({ value, onChange, shape, zero, onBlur, ...rest }: { value: number | null; onChange: (v: number | null) => void; shape: NumberShape; zero?: boolean; id?: string; "aria-label"?: string; onBlur?: () => void }) {
    // the box keeps its own blur (it clears its "too many digits" note), so leaving it is caught around it
    return (
        <span className="po-num" onBlur={onBlur}>
            <NumberField {...rest} value={value ?? ""} shape={shape} placeholder={zero ? "0" : ""}
                onChange={(text) => onChange(text === "" ? (zero ? 0 : null) : Number(text))} />
        </span>
    );
}

/** The header's labelled values: renamed, filled in, moved or taken out, and new ones added. */
function FieldsPanel({ content, setContent, show, touch }: { content: OrderContent; setContent: SetContent; show: Show; touch: (f: string) => () => void }) {
    const set = (i: number, change: Partial<OrderContent["fields"][number]>) =>
        setContent((c) => ({ ...c, fields: c.fields.map((f, j) => (j === i ? { ...f, ...change } : f)) }));
    return (
        <section className="panel mt" aria-labelledby="po-fields">
            <div className="panel-head">
                <div className="grow"><div className="panel-title" id="po-fields">Header fields</div><div className="panel-sub">Printed beside the supplier's name.</div></div>
                <button type="button" className="btn btn-sm" disabled={content.fields.length >= MAX_FIELDS}
                    onClick={() => setContent((c) => ({ ...c, fields: [...c.fields, { labelAr: null, labelEn: "New field", value: null, direction: "auto" }] }))}>
                    <Icon name="plus" />Add field
                </button>
            </div>
            <div className="panel-body">
                {content.fields.length === 0 && <div className="muted">No header fields: the order shows only the supplier's name.</div>}
                <ol className="po-fields">
                    {content.fields.map((f, i) => (
                        <li key={i} className="po-field">
                            <input className="input" dir="rtl" lang="ar" aria-label={`Field ${i + 1}, Arabic name`} placeholder="الاسم بالعربية" value={f.labelAr ?? ""}
                                onChange={(e) => set(i, { labelAr: e.target.value })} onBlur={touch(`content.fields[${i}].labelEn`)} />
                            <input className="input" aria-label={`Field ${i + 1}, English name`} placeholder="English name" value={f.labelEn ?? ""}
                                onChange={(e) => set(i, { labelEn: e.target.value })} onBlur={touch(`content.fields[${i}].labelEn`)} />
                            <input className="input po-field-value" dir={f.direction} aria-label={`${columnName(f)}, value`} placeholder="Value" value={f.value ?? ""}
                                onChange={(e) => set(i, { value: e.target.value })} onBlur={touch(`content.fields[${i}].value`)} />
                            <Select value={f.direction} onChange={(v) => set(i, { direction: v as Direction })} options={DIRECTIONS} aria-label={`${columnName(f)}, direction`} />
                            <MoveButtons what={columnName(f)} index={i} count={content.fields.length}
                                move={(to) => setContent((c) => ({ ...c, fields: moved(c.fields, i, to) }))} />
                            <button type="button" className="btn btn-sm btn-quiet" aria-label={`Remove ${columnName(f)}`}
                                onClick={() => setContent((c) => ({ ...c, fields: c.fields.filter((_, j) => j !== i) }))}><Icon name="x" /></button>
                            <div className="po-field-err">
                                <FieldError message={show(`content.fields[${i}].labelEn`)} />
                                <FieldError message={show(`content.fields[${i}].value`)} />
                            </div>
                        </li>
                    ))}
                </ol>
            </div>
        </section>
    );
}

function MoveButtons({ what, index, count, move }: { what: string; index: number; count: number; move: (to: number) => void }) {
    return (
        <span className="po-move">
            <button type="button" className="btn btn-sm btn-quiet" aria-label={`Move ${what} up`} disabled={index === 0} onClick={() => move(index - 1)}><Icon name="arrowUp" /></button>
            <button type="button" className="btn btn-sm btn-quiet" aria-label={`Move ${what} down`} disabled={index === count - 1} onClick={() => move(index + 1)}><Icon name="arrowDown" /></button>
        </span>
    );
}

/** The table's columns: named in Arabic and/or English, which way they read, how wide, in what order. Quantity, unit price and amount stay. */
function ColumnsEditor({ content, setContent, show }: { content: OrderContent; setContent: SetContent; show: Show }) {
    const set = (i: number, change: Partial<OrderColumn>) =>
        setContent((c) => ({ ...c, columns: c.columns.map((col, j) => (j === i ? { ...col, ...change } : col)) }));
    const hasDiscount = content.columns.some((c) => c.kind === "discount");

    function remove(i: number) {
        const gone = content.columns[i];
        setContent((c) => ({
            ...c,
            columns: c.columns.filter((_, j) => j !== i),
            // the rows lose what they held in it
            rows: c.rows.map((r) => {
                const cells = { ...r.cells };
                delete cells[gone.id];
                return gone.kind === "discount" ? { ...r, discount: null, cells } : { ...r, cells };
            }),
        }));
    }

    return (
        <div className="panel-body po-columns" aria-label="Columns">
            <ol className="po-fields">
                {content.columns.map((col, i) => (
                    <li key={col.id} className="po-field">
                        <input className="input" dir="rtl" lang="ar" aria-label={`Column ${i + 1}, Arabic name`} placeholder="الاسم بالعربية" value={col.labelAr ?? ""}
                            onChange={(e) => set(i, { labelAr: e.target.value })} />
                        <input className="input" aria-label={`Column ${i + 1}, English name`} placeholder="English name" value={col.labelEn ?? ""}
                            onChange={(e) => set(i, { labelEn: e.target.value })} />
                        {isFixed(col.kind) || col.kind === "discount"
                            ? <span className="po-static" title={isFixed(col.kind) ? "Every order has this column" : undefined}>{isFixed(col.kind) && <Icon name="lock" />}{KIND_LABELS[col.kind]}</span>
                            : <Select value={col.kind} onChange={(v) => set(i, { kind: v as OrderColumn["kind"] })} aria-label={`${columnName(col)}, kind`}
                                options={[{ value: "text", label: "Text" }, { value: "number", label: "Number" }]} />}
                        <Select value={col.direction} onChange={(v) => set(i, { direction: v as Direction })} options={DIRECTIONS} aria-label={`${columnName(col)}, direction`} />
                        <Select value={String(col.width)} onChange={(v) => set(i, { width: +v })} aria-label={`${columnName(col)}, width`}
                            options={Array.from({ length: MAX_WIDTH }, (_, w) => ({ value: String(w + 1), label: `Width ${w + 1}` }))} />
                        <MoveButtons what={columnName(col)} index={i} count={content.columns.length}
                            move={(to) => setContent((c) => ({ ...c, columns: moved(c.columns, i, to) }))} />
                        <button type="button" className="btn btn-sm btn-quiet" aria-label={`Remove ${columnName(col)}`} disabled={isFixed(col.kind)}
                            title={isFixed(col.kind) ? "Quantity, unit price and amount stay on every order" : undefined} onClick={() => remove(i)}><Icon name="x" /></button>
                        <div className="po-field-err"><FieldError message={show(`content.columns[${i}].labelEn`)} /></div>
                    </li>
                ))}
            </ol>
            <div className="row wrap" style={{ gap: 8 }}>
                <button type="button" className="btn btn-sm" disabled={content.columns.length >= MAX_COLUMNS}
                    onClick={() => setContent((c) => ({ ...c, columns: [...c.columns, { id: newColumnId(c.columns), kind: "text", labelAr: null, labelEn: "New column", direction: "auto", width: 2 }] }))}>
                    <Icon name="plus" />Add column
                </button>
                {!hasDiscount && (
                    <button type="button" className="btn btn-sm" disabled={content.columns.length >= MAX_COLUMNS}
                        onClick={() => setContent((c) => ({ ...c, columns: [...c.columns, { id: newColumnId(c.columns), kind: "discount", labelAr: "% حسم", labelEn: "Discount %", direction: "ltr", width: 1 }] }))}>
                        <Icon name="plus" />Add a discount column
                    </button>
                )}
            </div>
        </div>
    );
}

/**
 * The rows: a table on a wide screen, a card a row on a phone (the cells then carry their column's name). A row's
 * amount is worked out, and read-only, once its quantity and unit price are both filled in.
 */
function ItemsTable({ content, currency, setContent, show, touch }: { content: OrderContent; currency: Currency; setContent: SetContent; show: Show; touch: (f: string) => () => void }) {
    const setRow = (i: number, change: Partial<OrderRow>) => setContent((c) => ({ ...c, rows: c.rows.map((r, j) => (j === i ? { ...r, ...change } : r)) }));
    const setCell = (i: number, id: string, value: string) => setContent((c) => ({ ...c, rows: c.rows.map((r, j) => (j === i ? { ...r, cells: { ...r.cells, [id]: value } } : r)) }));
    const widths = content.columns.reduce((s, c) => s + c.width, 0) || 1;
    const amountShape = currency === "LBP" ? WHOLE_AMOUNT : AMOUNT;

    if (content.rows.length === 0) {
        return <div className="panel-body muted">No rows yet. Add one for each item ordered.</div>;
    }

    return (
        <div className="po-table-wrap">
            <table className="po-table">
                <colgroup>
                    <col style={{ width: "2.5rem" }} />
                    {content.columns.map((c) => <col key={c.id} style={{ width: `${(c.width / widths) * 100}%` }} />)}
                    <col style={{ width: "6.5rem" }} />
                </colgroup>
                <thead>
                    <tr>
                        <th scope="col" className="po-n">#</th>
                        {content.columns.map((c) => (
                            <th key={c.id} scope="col">
                                {c.labelAr?.trim() && <span className="po-ar" dir="rtl" lang="ar">{c.labelAr}</span>}
                                {c.labelEn?.trim() && <span className="po-en">{c.labelEn}</span>}
                            </th>
                        ))}
                        <th scope="col"><span className="sr">Row actions</span></th>
                    </tr>
                </thead>
                <tbody>
                    {content.rows.map((r, i) => (
                        <tr key={i}>
                            <td className="po-n mono" data-label="Row">{i + 1}</td>
                            {content.columns.map((c) => {
                                const name = `${columnName(c)}, row ${i + 1}`;
                                const at = `content.rows[${i}]`;
                                let cell: ReactNode;
                                if (c.kind === "quantity") cell = <Num aria-label={name} value={r.quantity} shape={QUANTITY} onChange={(v) => setRow(i, { quantity: v })} />;
                                else if (c.kind === "unit_price") cell = <Num aria-label={name} value={r.unitPrice} shape={UNIT_COST} onChange={(v) => setRow(i, { unitPrice: v })} />;
                                else if (c.kind === "discount") cell = <><Num aria-label={name} value={r.discount} shape={BOQ_PERCENT} onChange={(v) => setRow(i, { discount: v })} onBlur={touch(`${at}.discount`)} /><FieldError message={show(`${at}.discount`)} /></>;
                                else if (c.kind === "amount") {
                                    cell = isWorkedOut(r)
                                        ? <output className="po-amount mono" aria-label={name}>{exact(rowAmount(r, currency) ?? 0, currency, { cents: true, twoDecimals: currency === "USD" })}</output>
                                        : <><Num aria-label={name} value={r.amount} shape={amountShape} onChange={(v) => setRow(i, { amount: v })} onBlur={touch(`${at}.amount`)} /><FieldError message={show(`${at}.amount`)} /></>;
                                } else {
                                    cell = <><input className={cx("input", c.kind === "number" && "mono")} dir={c.direction} aria-label={name} value={r.cells[c.id] ?? ""}
                                        inputMode={c.kind === "number" ? "decimal" : undefined} onChange={(e) => setCell(i, c.id, e.target.value)} onBlur={touch(`${at}.cells.${c.id}`)} />
                                        <FieldError message={show(`${at}.cells.${c.id}`)} /></>;
                                }
                                return <td key={c.id} data-label={columnName(c)}>{cell}</td>;
                            })}
                            <td className="po-row-actions">
                                <MoveButtons what={`row ${i + 1}`} index={i} count={content.rows.length} move={(to) => setContent((cc) => ({ ...cc, rows: moved(cc.rows, i, to) }))} />
                                <button type="button" className="btn btn-sm btn-quiet" aria-label={`Remove row ${i + 1}`}
                                    onClick={() => setContent((cc) => ({ ...cc, rows: cc.rows.filter((_, j) => j !== i) }))}><Icon name="trash" /></button>
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function DeleteOrderModal({ order, onClose, onDeleted }: { order: SupplierOrder; onClose: () => void; onDeleted: () => void }) {
    const remove = useDeleteSupplierOrder();
    return (
        <Modal title={`Delete ${order.number}?`} sub="The order and its rows are removed from the list. This can't be undone here." onClose={onClose} size="md"
            foot={<>
                <span className="grow">{remove.error != null && <span className="err"><Icon name="alert" /><ErrorMessage error={remove.error} /></span>}</span>
                <button className="btn" onClick={onClose}>Keep it</button>
                <button className="btn btn-danger" disabled={remove.isPending}
                    onClick={() => remove.mutate(order.id, { onSuccess: () => { toast({ text: "Order deleted", sub: order.number, icon: "trash" }); onDeleted(); } })}>
                    {remove.isPending ? "Deleting…" : "Delete order"}
                </button>
            </>}>
            <p>{order.supplierName || "No supplier"} · {order.project.title} · {order.content.rows.length} {order.content.rows.length === 1 ? "row" : "rows"}</p>
        </Modal>
    );
}
