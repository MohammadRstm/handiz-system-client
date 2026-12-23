import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { loadFailed } from "@/api/queryState";
import { P } from "@/app/permissions/codes";
import { usePermissions } from "@/app/permissions/usePermissions";
import { PageHead } from "@/shared/components/Data/Panel";
import Pager from "@/shared/components/Data-Tables/Pager";
import Empty from "@/shared/components/Feedback/Empty";
import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import DateInput from "@/shared/components/Forms/DateInput";
import { FieldError } from "@/shared/components/Forms/Field";
import { SearchInput } from "@/shared/components/Forms/Filters";
import Select from "@/shared/components/Forms/Select";
import Modal from "@/shared/components/Overlays/Modal";
import { exact } from "@/shared/format/money";
import { fmtDateY } from "@/shared/format/time";
import useDebounce from "@/shared/hooks/useDebounce";
import { useFormErrors } from "@/shared/hooks/useFormErrors";
import Icon from "@/shared/icons/Icon";
import { clickable } from "@/shared/utils/clickable";
import { MAX_SUPPLIER } from "./orderDraft";
import { useCreateSupplierOrder, useOrderProjects, useSupplierOrders, type Currency, type SupplierOrderSummary } from "./supplierOrdersApi";

const PAGE_SIZE = 25;

/** Orders to suppliers, newest first: the caller's own, or everyone's for whoever manages them. Searched by project, number or supplier. */
export function SupplierOrdersPage() {
    const p = usePermissions();
    const navigate = useNavigate();
    const projects = useOrderProjects();
    const [projectId, setProjectId] = useState("");
    const [search, setSearch] = useState("");
    const [page, setPage] = useState(1);
    const [creating, setCreating] = useState(false);
    const words = useDebounce({ value: search.trim(), debounceTimeMs: 300 });
    const orders = useSupplierOrders({ projectId: projectId ? +projectId : null, search: words, page, pageSize: PAGE_SIZE });
    const manager = p.has(P.SUPPLIER_ORDER_MANAGE);
    const canCreate = p.has(P.SUPPLIER_ORDER_CREATE);
    const filtered = !!(projectId || words);
    const data = orders.data;
    const open = (id: number) => navigate(`/execution/supplier-orders/${id}`);

    return (
        <div className="page">
            <PageHead title="Supplier orders"
                sub={manager ? "Everyone's orders to suppliers, kept under their projects." : "Your orders to suppliers, kept under their projects. Only you see them."}
                actions={canCreate && <button className="btn btn-primary" onClick={() => setCreating(true)}><Icon name="plus" />New order</button>} />
            <div className="panel">
                <div className="panel-body">
                    <div className="row wrap" style={{ gap: 8 }}>
                        <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Number, supplier or project" width={240} aria-label="Search the orders" />
                        <Select style={{ width: 240 }} value={projectId} onChange={(v) => { setProjectId(v); setPage(1); }} aria-label="Filter by project" searchable
                            options={[{ value: "", label: "All projects" }, ...(projects.data ?? []).map((pr) => ({ value: String(pr.id), label: pr.title }))]} />
                        {filtered && <button className="btn btn-sm btn-quiet" onClick={() => { setProjectId(""); setSearch(""); setPage(1); }}>Clear</button>}
                        {data && <span className="muted grow" style={{ textAlign: "end", fontSize: 12 }}>{data.totalCount} {data.totalCount === 1 ? "order" : "orders"}</span>}
                    </div>
                    {loadFailed(orders) ? <div className="mt"><LoadError error={orders.error} retry={() => orders.refetch()} what="the orders" /></div>
                        : !data ? <div className="mt"><SkeletonLines lines={5} /></div>
                            : data.items.length === 0 ? (
                                <Empty art="search" title={filtered ? "No order matches" : "No orders yet"}
                                    text={filtered ? "Try another project or other words." : canCreate ? "Start one with New order: it begins with the usual columns, which you can change." : undefined} />
                            ) : (
                                <>
                                    <ul className="po-list mt" aria-label="Supplier orders">
                                        {data.items.map((o) => <OrderItem key={o.id} order={o} showWho={manager} onOpen={() => open(o.id)} />)}
                                    </ul>
                                    <Pager page={page} pageSize={PAGE_SIZE} total={data.totalCount} onPage={setPage} />
                                </>
                            )}
                </div>
            </div>
            {creating && <NewOrderModal onClose={() => setCreating(false)} onCreated={(id) => open(id)} defaultProjectId={projectId} />}
        </div>
    );
}

function OrderItem({ order, showWho, onOpen }: { order: SupplierOrderSummary; showWho: boolean; onOpen: () => void }) {
    return (
        <li className="po-item">
            <div className="po-item-main" {...clickable(onOpen, "link")} aria-label={`Open order ${order.number}`}>
                <div className="po-item-title">
                    <span className="mono">{order.number}</span>
                    <span className="po-supplier" dir="auto">{order.supplierName || "No supplier yet"}</span>
                    {order.lastEdited && <span className="badge">Last edited</span>}
                    {!order.project.isOpen && <span className="badge">Closed</span>}
                </div>
                <div className="po-item-sub muted">
                    <span>{order.project.title}</span>
                    <span>{fmtDateY(order.orderDate)}</span>
                    {showWho && <span>{order.createdBy.name}</span>}
                </div>
            </div>
            <div className="po-item-total mono">{exact(order.total, order.currency, { cents: true, twoDecimals: order.currency === "USD" })}</div>
        </li>
    );
}

/** A new order on an open project: the supplier, the currency and the date; the rest is filled in on the order itself. */
function NewOrderModal({ onClose, onCreated, defaultProjectId }: { onClose: () => void; onCreated: (id: number) => void; defaultProjectId: string }) {
    const projects = useOrderProjects();
    const create = useCreateSupplierOrder();
    const errors = useFormErrors();
    const openProjects = (projects.data ?? []).filter((pr) => pr.isOpen);
    const [projectId, setProjectId] = useState(() => (defaultProjectId && openProjects.some((pr) => String(pr.id) === defaultProjectId) ? defaultProjectId : ""));
    const [supplier, setSupplier] = useState("");
    const [currency, setCurrency] = useState<Currency>("USD");
    const [date, setDate] = useState("");
    const projectError = !projectId && "Choose the project this order is for.";
    const supplierError = supplier.trim().length > MAX_SUPPLIER && `At most ${MAX_SUPPLIER} characters.`;

    function submit(e?: FormEvent) {
        e?.preventDefault();
        if (create.isPending) return;
        if (projectError || supplierError) return errors.tried();
        create.mutate({ projectId: +projectId, supplierName: supplier.trim(), currency, ...(date ? { orderDate: date } : {}) }, {
            onSuccess: (order) => onCreated(order.id),
        });
    }

    return (
        <Modal title="New supplier order" sub="It starts with the usual header fields and columns. You can change, add or remove any of them." onClose={onClose} size="md"
            foot={<>
                <span className="grow">{create.error != null && <span className="err"><Icon name="alert" /><ErrorMessage error={create.error} /></span>}</span>
                <button className="btn" onClick={onClose}>Cancel</button>
                <button className="btn btn-primary" onClick={() => submit()} disabled={create.isPending}>{create.isPending ? "Creating…" : "Create order"}</button>
            </>}>
            <form onSubmit={submit} aria-label="New supplier order">
                <div className="field">
                    <label className="label required" htmlFor="po-project">Project</label>
                    {loadFailed(projects) ? <ErrorMessage error={projects.error} />
                        : <Select id="po-project" value={projectId} onChange={setProjectId} searchable
                            options={[{ value: "", label: projects.data ? "Choose a project" : "Loading…" }, ...openProjects.map((pr) => ({ value: String(pr.id), label: `${pr.title} · ${pr.code}` }))]} />}
                    <div className="hint">Open Execution projects only. The order is a paper kept with the project: it changes nothing in its money.</div>
                    <FieldError message={errors.show("project", projectError)} />
                </div>
                <div className="field mt">
                    <label className="label" htmlFor="po-supplier">Supplier</label>
                    <input id="po-supplier" className="input" dir="auto" value={supplier} onChange={(e) => setSupplier(e.target.value)} onBlur={errors.touch("supplier")}
                        placeholder="e.g. SIAB Electric" />
                    <FieldError message={errors.show("supplier", supplierError)} />
                </div>
                <div className="row mt wrap" style={{ gap: 12 }}>
                    <div className="field grow">
                        <label className="label" htmlFor="po-currency">Currency</label>
                        <Select id="po-currency" value={currency} onChange={(v) => setCurrency(v as Currency)}
                            options={[{ value: "USD", label: "US dollars (USD)" }, { value: "LBP", label: "Lebanese pounds (LBP)" }]} />
                    </div>
                    <div className="field grow">
                        <label className="label" htmlFor="po-date">Date</label>
                        <DateInput id="po-date" className="input" value={date} onChange={setDate} placeholder="Today" />
                    </div>
                </div>
            </form>
        </Modal>
    );
}
