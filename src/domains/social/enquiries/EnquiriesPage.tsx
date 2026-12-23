import { useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { loadFailed } from "@/api/queryState";
import Pager from "@/shared/components/Data-Tables/Pager";
import Panel, { PageHead } from "@/shared/components/Data/Panel";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { ChipGroup, SearchInput } from "@/shared/components/Forms/Filters";
import { fmtDate, fmtTime } from "@/shared/format/time";
import useDebounce from "@/shared/hooks/useDebounce";
import Icon from "@/shared/icons/Icon";
import { clickable } from "@/shared/utils/clickable";
import { LEAD_STATUS } from "../leads/leadsApi";
import EnquiryWindow from "./EnquiryWindow";
import { arrivedBy, useEnquiries, type EnquiryRow, type EnquiryStatus } from "./enquiriesApi";

const PAGE_SIZE = 30;
const ABOUT = "People who wrote through the website's contact form. Each is also emailed to the company.";

/**
 * The Social media area's Enquiries page (social_enquiries:view): every message the website's contact form sent, newest
 * first, the link each visitor arrived by when the API knows it, and how each was handled. People's details: they show
 * only here, to whoever holds the permission.
 */
export default function EnquiriesPage() {
    const [status, setStatus] = useState<EnquiryStatus | "all">("all");
    const [search, setSearch] = useState("");
    const [page, setPage] = useState(1);
    // the open one is in the address (?enquiry=<id>), so a link, or Proton, opens it too
    const [params, setParams] = useSearchParams();
    const linked = Number(params.get("enquiry"));
    const open = Number.isInteger(linked) && linked > 0 ? linked : null;
    const setOpen = (id: number | null) => {
        const next = new URLSearchParams(params);
        if (id != null) next.set("enquiry", String(id)); else next.delete("enquiry");
        setParams(next, { replace: id == null });
    };
    const top = useRef<HTMLDivElement>(null);
    const searched = useDebounce({ value: search.trim(), debounceTimeMs: 300 });
    const query = useEnquiries({ status: status === "all" ? undefined : status, search: searched || undefined, page, pageSize: PAGE_SIZE });
    const data = query.data;

    return (
        <div className="page">
            <PageHead title="Enquiries" sub={data ? `${data.newCount === 1 ? "1 new enquiry" : `${data.newCount} new enquiries`}. ${ABOUT}` : ABOUT} />
            <Panel>
                <div ref={top} />
                <div className="filters">
                    <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search names, emails, messages" width={240} aria-label="Search the enquiries" />
                    <ChipGroup value={status} onChange={(v) => { setStatus(v); setPage(1); }} aria-label="Status"
                        options={[{ value: "all" as const, label: "All" }, ...(Object.keys(LEAD_STATUS) as EnquiryStatus[]).map((s) => ({ value: s, label: LEAD_STATUS[s].label, count: s === "new" ? data?.newCount : undefined }))]} />
                </div>
                {loadFailed(query) ? <LoadError error={query.error} retry={() => query.refetch()} what="the enquiries" />
                    : !data ? <SkeletonLines lines={5} />
                        : data.items.length === 0 ? <p className="muted">{status !== "all" || searched ? "No enquiry matches." : "No enquiries yet. They arrive here when someone sends the website's contact form."}</p>
                            : (
                                <div className="tbl-wrap" style={{ opacity: query.isPlaceholderData ? 0.6 : 1 }}>
                                    <table className="tbl tbl-min">
                                        <thead>
                                            <tr><th>Name</th><th>Message</th><th>Arrived by</th><th>Sent</th><th>Status</th></tr>
                                        </thead>
                                        <tbody>
                                            {data.items.map((enquiry) => <Row key={enquiry.id} enquiry={enquiry} onOpen={() => setOpen(enquiry.id)} />)}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                {data && <Pager page={page} pageSize={PAGE_SIZE} total={data.totalCount} onPage={setPage} anchor={top} />}
            </Panel>
            {open != null && <EnquiryWindow id={open} onClose={() => setOpen(null)} />}
        </div>
    );
}

function Row({ enquiry, onOpen }: { enquiry: EnquiryRow; onOpen: () => void }) {
    const status = LEAD_STATUS[enquiry.status];
    return (
        <tr className="click" {...clickable(onOpen)}>
            <td>
                {enquiry.name}
                {enquiry.hasNote && <span title="Has a note" aria-label="Has a note"> <Icon name="chat" /></span>}
                <div className="muted">{enquiry.email}</div>
            </td>
            <td>{enquiry.messageStart}</td>
            <td className={enquiry.platform || enquiry.source ? undefined : "muted"}>{arrivedBy(enquiry)}</td>
            <td className="nowrap">{fmtDate(enquiry.receivedAt)}, {fmtTime(enquiry.receivedAt)}</td>
            <td className="nowrap"><span className={status.badge}>{status.label}</span></td>
        </tr>
    );
}
