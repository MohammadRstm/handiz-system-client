import { useState, type ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { isStatus } from "@/api/errors";
import { MissingRecord } from "@/app/pages/NotFound";
import { P } from "@/app/permissions/codes";
import { usePermissions } from "@/app/permissions/usePermissions";
import { canOpen } from "@/app/routing/routeTable";
import { useClient } from "@/domains/shared/clients/clientsApi";
import Panel, { PageHead } from "@/shared/components/Data/Panel";
import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { toast } from "@/shared/components/Feedback/toast";
import AutoGrowTextarea from "@/shared/components/Forms/AutoGrowTextarea";
import Modal from "@/shared/components/Overlays/Modal";
import { fmtDateY, fmtTime } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import MakeOpportunity from "../opportunities/MakeOpportunity";
import {
    EVIDENCE_FIELDS, LEAD_INTENT, LEAD_LABEL, LEAD_SERVICE, LEAD_STAGE, LEAD_STATUS, SEARCH_STATUS, STOP_REASON,
    isRunning, languageName, siteOf, usd, useCancelSearch, useLead, useSearch, useStartDeeperLook, useUpdateLead, webLink,
    type Lead, type LeadEvidence, type LeadStatus,
} from "../leadSearchApi";

const MAX_NOTE = 2000;

const APPROACH = { exa_search: "Exa search", claude_search: "Claude's web search" } as const;

/**
 * One lead (lead_search:view): what its page says, each field beside the quotes that back it, the page itself, what
 * found it, whether it is an existing client and what a deeper look found. With lead_search:run it can be shortlisted,
 * dismissed or noted, and a deeper look started after reading its cost. The quotes are strangers' words and show only here.
 * Whoever manages the opportunity board can make an opportunity of it, which shortlists it.
 */
export default function LeadPage() {
    const { id } = useParams();
    const leadId = Number(id);
    const valid = Number.isInteger(leadId) && leadId > 0;
    const query = useLead(valid ? leadId : null);
    if (!valid || isStatus(query.error, 404)) return <MissingRecord title="Lead not found" to="/leads/leads" back="Back to leads" />;
    if (query.isError && !query.data) return <div className="page"><LoadError error={query.error} retry={() => query.refetch()} what="the lead" /></div>;
    if (!query.data) return <div className="page" aria-busy="true"><SkeletonLines lines={8} /></div>;
    return <LeadView key={query.data.id} lead={query.data} />;
}

function LeadView({ lead }: { lead: Lead }) {
    const canRun = usePermissions().has(P.LEAD_SEARCH_RUN);
    const label = LEAD_LABEL[lead.label];
    const status = LEAD_STATUS[lead.status];
    const link = webLink(lead.url);
    return (
        <div className="page">
            <PageHead title={lead.organisation ?? (lead.privatePerson ? "A private person" : "Lead")}
                crumbs={<><Link to="/leads/leads">Leads</Link><Icon name="chevronRight" /><span>Lead</span></>}
                sub={
                    <span className="row wrap">
                        <span className={label.badge} title={label.hint}>{label.label}</span>
                        <span className={status.badge}>{status.label}</span>
                        <span>Score {lead.score} of 100</span>
                        <span>{siteOf(lead.url)}</span>
                    </span>
                }
                actions={
                    <>
                        <MakeOpportunity record={{ leadId: lead.id }} source="lead_search"
                            known={{ name: lead.description ?? "", organisation: lead.organisation ?? "", service: lead.service, market: lead.market, city: lead.city }} />
                        {canRun && <Decide lead={lead} />}
                    </>
                } />

            <div className="post-edit mt">
                <div className="sa">
                    <Panel title="What the page says" sub="Each field with the quotes behind it, in the page's own language.">
                        <Fields lead={lead} />
                    </Panel>
                    <DeeperLook lead={lead} canRun={canRun} />
                </div>
                <div className="post-side">
                    <Panel title="The lead" spot="lead_details">
                        <dl className="stack" style={{ gap: 8 }}>
                            <div>
                                <dt className="muted">Page</dt>
                                <dd>{link ? <a className="link" href={link} target="_blank" rel="noopener noreferrer">Open the page <Icon name="external" /></a> : lead.url}</dd>
                            </div>
                            <div><dt className="muted">Label</dt><dd>{label.label}{lead.labelReason && <div className="muted">{lead.labelReason}</div>}</dd></div>
                            <div><dt className="muted">Language</dt><dd>{languageName(lead.language)}</dd></div>
                            <div><dt className="muted">Existing client</dt><dd><ClientMatch lead={lead} /></dd></div>
                            <div><dt className="muted">Found by</dt><dd><FoundBy lead={lead} /></dd></div>
                            <div><dt className="muted">Checked</dt><dd>{fmtDateY(lead.checkedAt)}, {fmtTime(lead.checkedAt)}</dd></div>
                        </dl>
                    </Panel>
                    <Note lead={lead} canRun={canRun} />
                </div>
            </div>
        </div>
    );
}

/** The value of each field the quotes can back, and its quotes; fields with neither are left out. */
function Fields({ lead }: { lead: Lead }) {
    const values: Record<string, ReactNode> = {
        organisation: lead.organisation ?? (lead.privatePerson ? "A private person (no name or contact is kept)" : null),
        description: lead.description,
        service: lead.service ? LEAD_SERVICE[lead.service] : null,
        stage: LEAD_STAGE[lead.stage],
        intent: LEAD_INTENT[lead.intent],
        market: lead.market,
        city: lead.city,
        published_date: lead.publishedOn ? `${fmtDateY(lead.publishedOn)}${lead.dateSource === "estimated" ? " (the search provider's estimate)" : ""}` : null,
        deadline: lead.deadline ? fmtDateY(lead.deadline) : null,
    };
    const known = new Set(EVIDENCE_FIELDS.map((f) => f.field));
    const others = lead.evidence.filter((e) => !known.has(e.field));
    const rows = EVIDENCE_FIELDS
        .map((f) => ({ ...f, value: values[f.field], quotes: lead.evidence.filter((e) => e.field === f.field) }))
        .filter((f) => f.value != null || f.quotes.length > 0);

    return (
        <dl className="stack" style={{ gap: 12 }}>
            {rows.map((f) => (
                <div key={f.field}>
                    <dt className="muted">{f.label}</dt>
                    <dd>
                        {f.value ?? <span className="muted">Not given</span>}
                        {f.quotes.map((q) => <Quote key={q.id} quote={q} lead={lead} />)}
                    </dd>
                </div>
            ))}
            {others.length > 0 && (
                <div>
                    <dt className="muted">Other quotes</dt>
                    <dd>{others.map((q) => <Quote key={q.id} quote={q} lead={lead} />)}</dd>
                </div>
            )}
            {lead.evidence.length === 0 && <p className="muted">No quote backs this lead.</p>}
        </dl>
    );
}

/** A quote in the page's own words, with the page it is on when that isn't the lead's own, and how far it can be trusted. */
function Quote({ quote, lead }: { quote: LeadEvidence; lead: Lead }) {
    const link = quote.pageUrl !== lead.url ? webLink(quote.pageUrl) : null;
    return (
        <div className="tc-quote" style={{ marginTop: 6 }}>
            <div dir="auto" lang={lead.language ?? undefined}>“{quote.quote}”</div>
            <div className="muted" style={{ fontSize: 12 }}>
                {quote.source === "deeper_look" && <>From the deeper look · </>}
                {quote.pageUrl !== lead.url && (link
                    ? <><a className="link" href={link} target="_blank" rel="noopener noreferrer">{siteOf(quote.pageUrl)} <Icon name="external" /></a> · </>
                    : <>{quote.pageUrl} · </>)}
                {quote.confirmed ? "On the page" : "Not found in the page's text: it rests on the check's word"}
            </div>
        </div>
    );
}

/** Whether the lead is an existing client: named, and linked, only to someone who may see that client. */
function ClientMatch({ lead }: { lead: Lead }) {
    const c = lead.client;
    if (!c) return <>No</>;
    const what = c.match === "existing" ? "An existing client" : "Possibly an existing client";
    if (c.clientId == null) return <>{what}</>;
    return <>{what}: <ClientLink id={c.clientId} name={c.name ?? "the client"} /></>;
}

function ClientLink({ id, name }: { id: number; name: string }) {
    const permissions = usePermissions();
    const client = useClient(id).data;
    return client && permissions.canSeeDomain(client.domain) && canOpen(permissions, client.domain, `clients/${client.id}`)
        ? <Link className="link" to={`/${client.domain}/clients/${client.id}`}>{name}</Link>
        : <span>{name}</span>;
}

/** The objectives that found it, and how: each once. */
function FoundBy({ lead }: { lead: Lead }) {
    const seen = [...new Map(lead.foundBy.map((f) => [`${f.objectiveCode}-${f.approach}`, f])).values()];
    if (seen.length === 0) return <>–</>;
    return <>{seen.map((f) => `${f.objectiveCode} (${APPROACH[f.approach]})`).join(", ")}</>;
}

/** Shortlist, dismiss, or put it back among the new ones (lead_search:run). Who decided, and when, is kept. */
function Decide({ lead }: { lead: Lead }) {
    const update = useUpdateLead(lead.id);
    const decide = (status: LeadStatus) => update.mutate({ status }, {
        onSuccess: () => toast({ text: status === "new" ? "Lead put back with the new ones" : `Lead ${LEAD_STATUS[status].label.toLowerCase()}`, icon: "checkCircle" }),
        onError: () => toast({ text: "The lead wasn't changed", icon: "alert" }),
    });
    return (
        <>
            {lead.status !== "shortlisted" && <button type="button" className="btn btn-primary" disabled={update.isPending} onClick={() => decide("shortlisted")}><Icon name="check" />Shortlist</button>}
            {lead.status !== "dismissed" && <button type="button" className="btn" disabled={update.isPending} onClick={() => decide("dismissed")}><Icon name="x" />Dismiss</button>}
            {lead.status !== "new" && <button type="button" className="btn" disabled={update.isPending} onClick={() => decide("new")}>Put back as new</button>}
        </>
    );
}

/** The team's note, and who last decided on the lead. Only lead_search:run changes the note. */
function Note({ lead, canRun }: { lead: Lead; canRun: boolean }) {
    const update = useUpdateLead(lead.id);
    const [note, setNote] = useState(lead.note ?? "");
    const changed = note.trim() !== (lead.note ?? "");
    const decided = lead.decidedBy && lead.decidedAt
        ? <p className="muted">{LEAD_STATUS[lead.status].label} by {lead.decidedBy.name}, {fmtDateY(lead.decidedAt)}</p>
        : null;
    if (!canRun) {
        return (
            <Panel title="Note" spot="lead_note">
                {lead.note ? <p style={{ whiteSpace: "pre-wrap", margin: 0 }}>{lead.note}</p> : <p className="muted">No note.</p>}
                {decided}
            </Panel>
        );
    }
    return (
        <Panel title="Note" spot="lead_note"
            foot={
                <>
                    <div className="grow">{update.error ? <span className="err" role="alert"><Icon name="alert" /><ErrorMessage error={update.error} /></span> : null}</div>
                    <button type="button" className="btn btn-primary btn-sm" disabled={!changed || update.isPending}
                        onClick={() => update.mutate({ note: note.trim() }, { onSuccess: () => toast({ text: "Note saved", icon: "checkCircle" }) })}>
                        Save note
                    </button>
                </>
            }>
            <AutoGrowTextarea id="lead-note" className="textarea" minRows={3} maxRows={10} value={note} maxLength={MAX_NOTE} aria-label="Note"
                placeholder="Optional - who might know them, what to do next" onChange={(e) => setNote(e.target.value)} />
            {decided}
        </Panel>
    );
}

/**
 * The last deeper look's summary, and starting another (lead_search:run, on a lead that is no private person's and
 * matches no client). A started one is followed here until it ends; its starter is told too.
 */
function DeeperLook({ lead, canRun }: { lead: Lead; canRun: boolean }) {
    const [asking, setAsking] = useState(false);
    // a link (?deeper=1, as Proton opens it) shows the window with its estimate; only its Start button spends
    const [params, setParams] = useSearchParams();
    const linkedAsk = params.get("deeper") === "1" && canRun && lead.canLookDeeper;
    const stopAsking = () => {
        setAsking(false);
        if (params.has("deeper")) {
            params.delete("deeper");
            setParams(params, { replace: true });
        }
    };
    const [runId, setRunId] = useState<number | null>(null);
    const run = useSearch(runId).data?.run;
    const cancel = useCancelSearch();
    const why = lead.privatePerson ? "A deeper look isn't offered on a private person's request."
        : lead.client ? "A deeper look isn't offered on a lead that matches a client."
            : null;

    return (
        <Panel title="Deeper look" spot="lead_deeper_look"
            sub={lead.lookedIntoAt ? `Looked into ${fmtDateY(lead.lookedIntoAt)}. Its quotes are among the fields above.` : "A search around this opportunity, for what its page doesn't say."}
            tools={lead.canLookDeeper && !(run && isRunning(run)) && (
                <button type="button" className="btn btn-sm" onClick={() => setAsking(true)}><Icon name="search" />{lead.lookedIntoAt ? "Look deeper again" : "Look deeper"}</button>
            )}>
            {run && (
                <div className={`banner ${isRunning(run) ? "hold" : run.status === "completed" ? "done" : "attn"}`} role="status">
                    <Icon name={SEARCH_STATUS[run.status].icon} />
                    <div className="grow">
                        {isRunning(run) ? "The deeper look is running. This page can be left: you'll be told when it ends."
                            : `The deeper look ${SEARCH_STATUS[run.status].label.toLowerCase()}, having spent ${usd(run.spentUsd)}.`}
                        {run.stopReason && <> {STOP_REASON[run.stopReason]}</>}
                    </div>
                    {isRunning(run) && !run.cancelRequested && (
                        <button type="button" className="btn btn-sm" disabled={cancel.isPending} onClick={() => cancel.mutate(run.id)}>Cancel it</button>
                    )}
                </div>
            )}
            {cancel.error && <div className="err" role="alert"><Icon name="alert" /><ErrorMessage error={cancel.error} /></div>}
            {lead.deeperLookNote ? <p style={{ whiteSpace: "pre-wrap" }}>{lead.deeperLookNote}</p> : !run && <p className="muted">None yet.</p>}
            {canRun && !lead.canLookDeeper && why && <p className="muted">{why}</p>}
            {(asking || linkedAsk) && <StartDeeperLook lead={lead} onClose={stopAsking} onStarted={setRunId} />}
        </Panel>
    );
}

function StartDeeperLook({ lead, onClose, onStarted }: { lead: Lead; onClose: () => void; onStarted: (runId: number) => void }) {
    const start = useStartDeeperLook(lead.id);
    return (
        <Modal size="md" title="Look deeper at this lead" onClose={onClose}
            foot={
                <>
                    <div className="grow">{start.error ? <span className="err" role="alert"><Icon name="alert" /><ErrorMessage error={start.error} /></span> : null}</div>
                    <button type="button" className="btn" onClick={onClose}>Cancel</button>
                    <button type="button" className="btn btn-primary" disabled={start.isPending}
                        onClick={() => start.mutate(undefined, { onSuccess: (run) => { onStarted(run.id); onClose(); toast({ text: "Deeper look started", icon: "checkCircle" }); } })}>
                        Start, about {usd(lead.deeperLookEstimateUsd)}
                    </button>
                </>
            }>
            <p>
                Claude searches the web around this opportunity and adds what it finds to the lead, each quote with the page it
                came from. It is sent only what the lead's own page said, never anything about the company's clients.
            </p>
            <p>
                It should cost about <b>{usd(lead.deeperLookEstimateUsd)}</b>, paid to the providers within what is left of the
                month's cap. It runs in the background, and you are told when it ends.
            </p>
        </Modal>
    );
}
