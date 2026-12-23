import { useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { loadFailed } from "@/api/queryState";
import Pager from "@/shared/components/Data-Tables/Pager";
import Panel, { PageHead } from "@/shared/components/Data/Panel";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { ChipGroup, SearchInput } from "@/shared/components/Forms/Filters";
import useDebounce from "@/shared/hooks/useDebounce";
import LeadCard from "./LeadCard";
import LeadWindow from "./LeadWindow";
import { LEAD_STATUS, useLeads, type LeadStatus } from "./leadsApi";

const PAGE_SIZE = 30;

/**
 * The Social media area's Leads page (social_leads:view): everyone who filled in one of the company's ad forms, newest
 * first, as cards with what they want and a way to reach them. Leads are people's details: they show only here, to whoever holds the permission.
 */
export default function LeadsPage() {
    const [status, setStatus] = useState<LeadStatus | "all">("all");
    const [search, setSearch] = useState("");
    const [page, setPage] = useState(1);
    // the open one is in the address (?lead=<id>), so a link, or Proton, opens it too
    const [params, setParams] = useSearchParams();
    const linked = Number(params.get("lead"));
    const open = Number.isInteger(linked) && linked > 0 ? linked : null;
    const setOpen = (id: number | null) => {
        const next = new URLSearchParams(params);
        if (id != null) next.set("lead", String(id)); else next.delete("lead");
        setParams(next, { replace: id == null });
    };
    const top = useRef<HTMLDivElement>(null);
    const searched = useDebounce({ value: search.trim(), debounceTimeMs: 300 });
    const query = useLeads({ status: status === "all" ? undefined : status, search: searched || undefined, page, pageSize: PAGE_SIZE });
    const data = query.data;

    return (
        <div className="page">
            <PageHead title="Leads"
                sub={data ? `${data.newCount === 1 ? "1 new lead" : `${data.newCount} new leads`}. People who filled in one of the company's Facebook instant forms.`
                    : "People who filled in one of the company's Facebook instant forms."} />
            <Panel>
                <div ref={top} />
                <div className="filters">
                    <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search names, phones, emails" width={240} aria-label="Search the leads" />
                    <ChipGroup value={status} onChange={(v) => { setStatus(v); setPage(1); }} aria-label="Status"
                        options={[{ value: "all" as const, label: "All" }, ...(Object.keys(LEAD_STATUS) as LeadStatus[]).map((s) => ({ value: s, label: LEAD_STATUS[s].label, count: s === "new" ? data?.newCount : undefined }))]} />
                </div>
                {loadFailed(query) ? <LoadError error={query.error} retry={() => query.refetch()} what="the leads" />
                    : !data ? <SkeletonLines lines={5} />
                        : data.items.length === 0 ? <p className="muted">{status !== "all" || searched ? "No lead matches." : "No leads yet. They arrive here from the company's Leads ads."}</p>
                            : (
                                <ul className="lead-grid" aria-label="Leads" style={{ opacity: query.isPlaceholderData ? 0.6 : 1 }}>
                                    {data.items.map((lead) => <LeadCard key={lead.id} lead={lead} onOpen={() => setOpen(lead.id)} />)}
                                </ul>
                            )}
                {data && <Pager page={page} pageSize={PAGE_SIZE} total={data.totalCount} onPage={setPage} anchor={top} />}
            </Panel>
            {open != null && <LeadWindow id={open} onClose={() => setOpen(null)} />}
        </div>
    );
}
