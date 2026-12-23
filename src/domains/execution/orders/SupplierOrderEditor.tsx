import { useEffect, useMemo, useState } from "react";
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
import { AMOUNT, WHOLE_AMOUNT, type NumberShape } from "@/shared/format/limits";
import { exact } from "@/shared/format/money";
import { fmtDateY, fmtNumber } from "@/shared/format/time";
import { useFormErrors } from "@/shared/hooks/useFormErrors";
import Icon from "@/shared/icons/Icon";
import { cx } from "@/shared/utils/cx";
import {
    converted, draftErrors, forSave, MAX_SUPPLIER, otherCurrency, rowDraftOf, rowDraftUsed, rowOf, totalsOf, withBlankRows, type RowDraft,
} from "./orderDraft";
import OrderSheet from "./OrderSheet";
import {
    orderPdfUrl, useDeleteSupplierOrder, useDuplicateSupplierOrder, useLbpRate, useSaveSupplierOrder, useSupplierOrder,
    type Currency, type OrderContent, type SupplierOrder,
} from "./supplierOrdersApi";

const LIST = "/execution/supplier-orders";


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

/** The order as edited: its rows as typed (orderDraft's RowDraft), the rest as the API keeps it. */
type Draft = { supplierName: string; currency: Currency; orderDate: string; content: Omit<OrderContent, "rows">; rows: RowDraft[] };

const draftOf = (o: SupplierOrder): Draft => {
    const { rows, ...content } = o.content;
    return { supplierName: o.supplierName || "", currency: o.currency as Currency, orderDate: o.orderDate, content, rows: withBlankRows(rows.map(rowDraftOf)) };
};
const contentOf = (d: Draft): OrderContent => ({ ...d.content, rows: d.rows.map(rowOf) });
/** What a save would send, to tell whether anything changed. */
const sent = (d: Draft) => JSON.stringify({ s: d.supplierName.trim(), c: d.currency, d: d.orderDate, x: forSave(contentOf(d)) });

/** The API names a row by its place among the rows sent, which leave out blank ones: this names it by its place in the sheet. */
function sheetErrors(api: Record<string, string>, rows: RowDraft[]): Record<string, string> {
    const used = rows.map((r, i) => (rowDraftUsed(r) ? i : -1)).filter((i) => i >= 0);
    return Object.fromEntries(Object.entries(api).map(([k, m]) => [k.replace(/^content\.rows\[(\d+)\]/, (_, i: string) => `content.rows[${used[+i] ?? i}]`), m]));
}

/**
 * One order, edited in place and saved whole. Amounts and totals follow the typing (orderDraft.ts); the PDF, the
 * amount in words and the saved figures are the API's.
 */
function OrderEditor({ order: initial }: { order: SupplierOrder }) {
    const navigate = useNavigate();
    const [saved, setSaved] = useState(initial);
    const [draft, setDraft] = useState<Draft>(() => draftOf(initial));
    const [deleting, setDeleting] = useState(false);
    const save = useSaveSupplierOrder(saved.id);
    const duplicate = useDuplicateSupplierOrder();
    const rate = useLbpRate(draft.orderDate);
    const errors = useFormErrors();
    const editable = saved.canEdit;
    const baseline = useMemo(() => sent(draftOf(saved)), [saved]);
    const dirty = sent(draft) !== baseline;
    const problems = useMemo(() => {
        const found = draftErrors(contentOf(draft));
        if (draft.supplierName.trim().length > MAX_SUPPLIER) found.supplierName = `At most ${MAX_SUPPLIER} characters.`;
        return found;
    }, [draft]);
    const apiErrors = save.error ? sheetErrors(toApiError(save.error).fieldErrors, draft.rows) : {};
    const conflict = save.error != null && isStatus(save.error, 409);
    const show = (at: string) => errors.show(at, problems[at]) ?? (dirty ? undefined : apiErrors[at]);

    // a page left with unsaved changes asks first
    useEffect(() => {
        if (!dirty) return;
        const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [dirty]);

    const setContent = (change: (c: Draft["content"]) => Draft["content"]) => setDraft((d) => ({ ...d, content: change(d.content) }));

    /** Saves when there are changes; answers the order as saved, or null when it couldn't be. */
    async function saveNow(): Promise<SupplierOrder | null> {
        if (!dirty) return saved;
        if (Object.keys(problems).length) { errors.tried(); return null; }
        try {
            // orders name no supplier (owner, 22 Dec 2026): sent empty until the API stops taking it
            const next = await save.mutateAsync({ supplierName: draft.supplierName.trim() || null, currency: draft.currency, orderDate: draft.orderDate, content: forSave(contentOf(draft)), updatedAt: saved.updatedAt });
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

    const totals = totalsOf(contentOf(draft), draft.currency);
    const rowCount = draft.rows.filter(rowDraftUsed).length;
    const other = converted(totals.total, draft.currency, rate.data?.lbpPerUsd);
    const fmt = (n: number, currency: Currency = draft.currency) => exact(n, currency, { cents: true, twoDecimals: currency === "USD" });

    return (
        <div className="page po-editor">
            <PageHead
                crumbs={<Link to={LIST}>Supplier orders</Link>}
                title={<span className="mono">{saved.number}</span>}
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


                <section className="panel mt mat-sheet" aria-labelledby="po-items">
                    <div className="panel-head">
                        <div className="grow"><div className="panel-title" id="po-items">Items</div><div className="panel-sub">{rowCount === 0 ? "No rows yet" : `${rowCount} ${rowCount === 1 ? "row" : "rows"}`}</div></div>
                    </div>
                    {editable && (
                        <div className="sh-help">
                            <span className="sh-key"><kbd>Enter</kbd> next column</span><span className="sh-key"><kbd>Shift</kbd>+<kbd>Enter</kbd> back</span>
                            <span className="sh-key"><kbd>←</kbd><kbd>→</kbd><kbd>↑</kbd><kbd>↓</kbd> move between cells</span>
                            <span className="grow" />
                            <span className="muted">More rows are added as you fill them</span>
                        </div>
                    )}
                    {editable && (
                        <div className="sh-help">
                            <span className="muted">
                                Quantity and unit price are optional. With both, Amount is worked out for you; type an Amount over them and the unit price is adjusted to match.
                                Without them, type the Amount. Rename a column in its header, and use its <b>⋯</b> menu or <b>+ Column</b> for the rest.
                            </span>
                        </div>
                    )}
                    <OrderSheet columns={draft.content.columns} rows={draft.rows} currency={draft.currency} readOnly={!editable} problems={{ ...apiErrors, ...problems }} errors={errors}
                        onColumns={(columns, rows) => setDraft((d) => ({ ...d, content: { ...d.content, columns }, rows: rows ?? d.rows }))}
                        onRows={(rows) => setDraft((d) => ({ ...d, rows }))} />
                    <div className="panel-body" style={{ paddingTop: 8 }}><FieldError message={show("content.columns")} /><FieldError message={show("content.rows")} /></div>
                </section>

                <section className="panel mt" aria-labelledby="po-totals">
                    <div className="panel-head"><div className="panel-title" id="po-totals">Totals</div></div>
                    <div className="panel-body po-totals-wrap">
                        <div className="po-note-field">
                            <label className="label" htmlFor="po-supplier">Supplier <span className="muted">(optional)</span></label>
                            <input id="po-supplier" className="input" dir="auto" value={draft.supplierName} placeholder="Printed on the order when given"
                                onChange={(e) => setDraft((d) => ({ ...d, supplierName: e.target.value }))} onBlur={errors.touch("supplierName")}
                                aria-describedby="po-supplier-err" />
                            <span id="po-supplier-err"><FieldError message={show("supplierName")} /></span>
                            <label className="label mt" htmlFor="po-note">Note</label>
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
            <p>{order.project.title} · {order.content.rows.length} {order.content.rows.length === 1 ? "row" : "rows"}</p>
        </Modal>
    );
}
