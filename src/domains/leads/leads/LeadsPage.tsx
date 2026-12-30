import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { loadFailed } from "@/api/queryState";
import SampleData from "@/demo/SampleData";
import Pager from "@/shared/components/Data-Tables/Pager";
import Panel, { PageHead } from "@/shared/components/Data/Panel";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { ChipGroup, Toggle } from "@/shared/components/Forms/Filters";
import Select from "@/shared/components/Forms/Select";
import { fmtDateY } from "@/shared/format/time";
import { clickable } from "@/shared/utils/clickable";
import {
    LANGUAGES, LEAD_LABEL, LEAD_STAGE, LEAD_STATUS, siteOf, useLeadSearchProfile, useLeads,
    type LeadLabel, type LeadRow, type LeadStatus,
} from "../leadSearchApi";

const PAGE_SIZE = 30;

/**
 * Lead Search's Leads page (lead_search:view): the leads its searches found on the public web, soonest deadline first,
 * then the best scores. Expired and dismissed leads are left out unless the filters ask for them. A lead opens on its
 * own page, with the quotes behind it.
 */
export default function LeadsPage() {
    const navigate = useNavigate();
    const [status, setStatus] = useState<LeadStatus | "all">("all");
    const [market, setMarket] = useState("all");
    const [language, setLanguage] = useState("all");
    const [label, setLabel] = useState<LeadLabel | "all">("all");
    const [hidden, setHidden] = useState(false);
    const [page, setPage] = useState(1);
    const top = useRef<HTMLDivElement>(null);
    const profile = useLeadSearchProfile();
    const query = useLeads({
        status: status === "all" ? undefined : status,
        market: market === "all" ? undefined : market,
        language: language === "all" ? undefined : language,
        label: label === "all" ? undefined : label,
        includeHidden: hidden,
        page,
        pageSize: PAGE_SIZE,
    });
    const data = query.data;
    const filtered = status !== "all" || market !== "all" || language !== "all" || label !== "all";
    const filter = <V,>(set: (v: V) => void) => (v: V) => { set(v); setPage(1); };

    return (
        <div className="page">
            <PageHead title={<>Leads<SampleData /></>} sub="Work for the company found on the public web, each checked against its own page. Nothing is ever sent to anyone found." />
            <Panel>
                <div ref={top} />
                <div className="filters">
                    <ChipGroup value={status} onChange={filter(setStatus)} aria-label="Status"
                        options={[{ value: "all" as const, label: "All" }, ...(Object.keys(LEAD_STATUS) as LeadStatus[]).map((s) => ({ value: s, label: LEAD_STATUS[s].label }))]} />
                    <div className="grow" />
                    <div style={{ width: 150 }}>
                        <Select className="select sm" aria-label="Market" value={market} onChange={filter(setMarket)}
                            options={[{ value: "all", label: "Every market" }, ...(profile.data?.markets ?? []).map((m) => ({ value: m.code, label: m.name }))]} />
                    </div>
                    <div style={{ width: 150 }}>
                        <Select className="select sm" aria-label="Language" value={language} onChange={filter(setLanguage)}
                            options={[{ value: "all", label: "Every language" }, ...Object.entries(LANGUAGES).map(([code, name]) => ({ value: code, label: name }))]} />
                    </div>
                    <div style={{ width: 170 }}>
                        <Select className="select sm" aria-label="Label" value={label} onChange={filter(setLabel)}
                            options={[{ value: "all" as const, label: "Every label" }, ...(Object.keys(LEAD_LABEL) as LeadLabel[]).map((l) => ({ value: l, label: LEAD_LABEL[l].label }))]} />
                    </div>
                    <span className="row" style={{ gap: 8 }}>
                        <Toggle checked={hidden} onChange={filter(setHidden)} label="Show expired and dismissed leads" />
                        <span className="muted">Expired and dismissed</span>
                    </span>
                </div>
                {loadFailed(query) ? <LoadError error={query.error} retry={() => query.refetch()} what="the leads" />
                    : !data ? <SkeletonLines lines={5} />
                        : data.items.length === 0 ? (
                            <p className="muted">
                                {filtered || hidden ? "No lead matches." : <>No leads yet. A search on the <Link className="link" to="/leads/searches">Searches</Link> page finds them.</>}
                            </p>
                        ) : (
                            <div className="tbl-wrap" style={{ opacity: query.isPlaceholderData ? 0.6 : 1 }}>
                                <table className="tbl tbl-min">
                                    <thead>
                                        <tr><th>Organisation</th><th>Market</th><th>Stage</th><th>Label</th><th>Deadline</th><th className="r">Score</th><th>Status</th></tr>
                                    </thead>
                                    <tbody>
                                        {data.items.map((lead) => <Row key={lead.id} lead={lead} onOpen={() => navigate(`/leads/leads/${lead.id}`)} />)}
                                    </tbody>
                                </table>
                            </div>
                        )}
                {data && <Pager page={page} pageSize={PAGE_SIZE} total={data.total} onPage={setPage} anchor={top} />}
            </Panel>
        </div>
    );
}

function Row({ lead, onOpen }: { lead: LeadRow; onOpen: () => void }) {
    const label = LEAD_LABEL[lead.label];
    const status = LEAD_STATUS[lead.status];
    return (
        <tr className="click" {...clickable(onOpen)}>
            <td>
                <div>
                    {lead.organisation ?? <span className="muted">{lead.privatePerson ? "A private person" : "No organisation named"}</span>}
                    {lead.clientMatch && <> <span className="badge badge-hold">{lead.clientMatch === "existing" ? "Existing client" : "Possible client"}</span></>}
                </div>
                <div className="muted trunc" style={{ fontSize: 12 }}>{siteOf(lead.url)}</div>
            </td>
            <td className="nowrap">{lead.market ?? "–"}</td>
            <td className="nowrap">{LEAD_STAGE[lead.stage]}</td>
            <td className="nowrap"><span className={label.badge} title={label.hint}>{label.label}</span></td>
            <td className="nowrap">{lead.deadline ? fmtDateY(lead.deadline) : "–"}</td>
            <td className="r">{lead.score}</td>
            <td className="nowrap"><span className={status.badge}>{status.label}</span></td>
        </tr>
    );
}
