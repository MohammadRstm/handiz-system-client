import { useState } from "react";
import { Link } from "react-router";
import { P } from "@/app/permissions/codes";
import { usePermissions } from "@/app/permissions/usePermissions";
import { canOpen } from "@/app/routing/routeTable";
import ClientModal from "@/domains/shared/clients/ClientModal";
import { useClient } from "@/domains/shared/clients/clientsApi";
import MakeOpportunity from "@/domains/leads/opportunities/MakeOpportunity";
import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { toast } from "@/shared/components/Feedback/toast";
import AutoGrowTextarea from "@/shared/components/Forms/AutoGrowTextarea";
import { ChipGroup } from "@/shared/components/Forms/Filters";
import Modal from "@/shared/components/Overlays/Modal";
import Popover from "@/shared/components/Overlays/Popover";
import { DOMAIN_LABEL } from "@/shared/format/labels";
import { fmtDateY, fmtTime, relTime } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import { cx } from "@/shared/utils/cx";
import LeadContact from "./LeadContact";
import { questionLabel } from "./leadRules";
import { LEAD_STATUS, useLead, useUpdateLead, type Lead, type LeadStatus } from "./leadsApi";

const MAX_NOTE = 1000;

/** One lead: how to reach them, what they want, and how it was handled. Make a client opens the usual client form, filled in. */
export default function LeadWindow({ id, onClose }: { id: number; onClose: () => void }) {
    const query = useLead(id);
    if (!query.data) {
        return (
            <Modal title="Lead" onClose={onClose}>
                {query.isError ? <LoadError error={query.error} retry={() => query.refetch()} what="the lead" /> : <SkeletonLines lines={5} />}
            </Modal>
        );
    }
    return <LeadDetail key={query.data.id} lead={query.data} onClose={onClose} />;
}

function LeadDetail({ lead, onClose }: { lead: Lead; onClose: () => void }) {
    const permissions = usePermissions();
    const update = useUpdateLead(lead.id);
    const [status, setStatus] = useState<LeadStatus>(lead.status);
    const [note, setNote] = useState(lead.note ?? "");
    // the business the new client belongs to: asked only when the caller sees more than one
    const businesses = permissions.visibleDomains;
    const [making, setMaking] = useState<string | null>(null);
    const canMakeClient = permissions.has(P.CLIENT_CREATE) && businesses.length > 0 && lead.clientId == null;
    const changed = status !== lead.status || note.trim() !== (lead.note ?? "");

    // a lead that became a client keeps its client; any other status has none
    const save = () => update.mutate(
        { status, note: note.trim() || null, clientId: status === "became_client" ? lead.clientId : null },
        { onSuccess: () => toast({ text: "Lead saved", icon: "checkCircle" }) },
    );

    const madeClient = (clientId: number) => update.mutate(
        { status: "became_client", note: note.trim() || null, clientId },
        { onSuccess: () => { setStatus("became_client"); toast({ text: "The lead became a client", icon: "checkCircle" }); } },
    );

    // became_client is set by Make a client, never chosen by hand
    const options = (Object.keys(LEAD_STATUS) as LeadStatus[])
        .filter((s) => s !== "became_client" || lead.status === "became_client")
        .map((s) => ({ value: s, label: LEAD_STATUS[s].label }));

    return (
        <>
            <Modal size="md" title={lead.fullName ?? "Lead"} onClose={onClose}
                sub={<span title={`${fmtDateY(lead.sentAt)}, ${fmtTime(lead.sentAt)}`}>
                    <span className={LEAD_STATUS[lead.status].badge}>{LEAD_STATUS[lead.status].label}</span>
                    {" "}Sent {relTime(lead.sentAt)} · {lead.formName ?? "An instant form"}{lead.campaignName && <> · {lead.campaignName}</>}
                </span>}
                foot={
                    <>
                        <div className="grow">{update.error ? <span className="err" role="alert"><Icon name="alert" /><ErrorMessage error={update.error} /></span> : null}</div>
                        {lead.clientId == null && <MakeOpportunity record={{ socialLeadId: lead.id }} source="lead_ad" known={{ organisation: lead.fullName ?? "" }} />}
                        {canMakeClient && (
                            businesses.length === 1
                                ? <button type="button" className="btn" disabled={update.isPending} onClick={() => setMaking(businesses[0])}><Icon name="userPlus" />Make a client</button>
                                : (
                                    <Popover align="right" trigger={(open, toggle) => (
                                        <button type="button" className={cx("btn", open && "on")} disabled={update.isPending} onClick={toggle} aria-haspopup="menu" aria-expanded={open}>
                                            <Icon name="userPlus" />Make a client<Icon name="chevronDown" />
                                        </button>
                                    )}>
                                        {(close) => businesses.map((d) => (
                                            <button key={d} type="button" className="pop-item" onClick={() => { close(); setMaking(d); }}>
                                                {/^[AEIOU]/.test(DOMAIN_LABEL[d]) ? "An" : "A"} {DOMAIN_LABEL[d]} client
                                            </button>
                                        ))}
                                    </Popover>
                                )
                        )}
                        {changed
                            ? <button type="button" className="btn btn-primary" disabled={update.isPending} onClick={save}>{update.isPending ? "Saving…" : "Save"}</button>
                            : <button type="button" className="btn" onClick={onClose}>Close</button>}
                    </>
                }>
                <section className="lead-section" aria-label="Reach them">
                    <LeadContact phone={lead.phone} email={lead.email} name={lead.fullName} big />
                    <div className="lead-details muted">
                        {lead.phone && <span>{lead.phone}</span>}
                        {lead.email && <span>{lead.email}</span>}
                    </div>
                </section>

                {lead.answers.length > 0 && (
                    <section className="lead-section">
                        <h3 className="lead-section-title">What they want</h3>
                        <dl className="lead-answers">
                            {lead.answers.map((a, i) => (
                                <div key={i}><dt>{questionLabel(a.question)}</dt><dd>{a.answer}</dd></div>
                            ))}
                        </dl>
                    </section>
                )}

                <section className="lead-section">
                    <h3 className="lead-section-title">Follow-up</h3>
                    {lead.status === "became_client" ? (
                        <p>Became a client{lead.clientId != null && <>: <ClientLink id={lead.clientId} /></>}</p>
                    ) : (
                        <ChipGroup value={status} options={options} onChange={setStatus} aria-label="Status" />
                    )}
                    <div className="field mt-s">
                        <label className="label" htmlFor="lead-note">Note</label>
                        <AutoGrowTextarea id="lead-note" className="textarea" minRows={2} maxRows={8} value={note} maxLength={MAX_NOTE}
                            placeholder="What was said, when to call back" onChange={(e) => setNote(e.target.value)} />
                    </div>
                    {lead.handledByName && <p className="hint mt-s">Last handled by {lead.handledByName}{lead.handledAt && `, ${fmtDateY(lead.handledAt)}`}</p>}
                </section>
            </Modal>
            {making && (
                <ClientModal domain={making} prefillName={lead.fullName ?? undefined} prefillContacts={{ email: lead.email, phone: lead.phone }} prefillSource="lead_ad"
                    onClose={(saved) => { setMaking(null); if (saved) madeClient(saved.id); }} />
            )}
        </>
    );
}

/** The client a lead became, linked when the caller may open it. */
function ClientLink({ id }: { id: number }) {
    const permissions = usePermissions();
    const client = useClient(permissions.has(P.CLIENT_VIEW) ? id : null);
    const c = client.data;
    if (!c) return <span>A client</span>;
    return permissions.canSeeDomain(c.domain) && canOpen(permissions, c.domain, `clients/${c.id}`)
        ? <Link className="link" to={`/${c.domain}/clients/${c.id}`}>{c.displayName}</Link>
        : <span>{c.displayName}</span>;
}
