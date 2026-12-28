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
import Select from "@/shared/components/Forms/Select";
import Modal from "@/shared/components/Overlays/Modal";
import { DOMAIN_LABEL } from "@/shared/format/labels";
import { fmtDateY, fmtTime } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import { LEAD_STATUS } from "../leads/leadsApi";
import { arrivedBy, useEnquiry, useUpdateEnquiry, type Enquiry, type EnquiryStatus } from "./enquiriesApi";

const MAX_NOTE = 1000;

/** One enquiry: what they wrote, the link they arrived by, and how it was handled. Make a client opens the usual client form, filled in. */
export default function EnquiryWindow({ id, onClose }: { id: number; onClose: () => void }) {
    const query = useEnquiry(id);
    if (!query.data) {
        return (
            <Modal title="Enquiry" onClose={onClose}>
                {query.isError ? <LoadError error={query.error} retry={() => query.refetch()} what="the enquiry" /> : <SkeletonLines lines={5} />}
            </Modal>
        );
    }
    return <EnquiryDetail key={query.data.id} enquiry={query.data} onClose={onClose} />;
}

function EnquiryDetail({ enquiry, onClose }: { enquiry: Enquiry; onClose: () => void }) {
    const permissions = usePermissions();
    const update = useUpdateEnquiry(enquiry.id);
    const [status, setStatus] = useState<EnquiryStatus>(enquiry.status);
    const [note, setNote] = useState(enquiry.note ?? "");
    // the business the new client belongs to: asked only when the caller sees more than one
    const businesses = permissions.visibleDomains.filter((d) => d === "design" || d === "execution");
    const [making, setMaking] = useState<string | null>(null);
    const canMakeClient = permissions.has(P.CLIENT_CREATE) && businesses.length > 0 && enquiry.clientId == null;
    const changed = status !== enquiry.status || note.trim() !== (enquiry.note ?? "");

    // an enquiry that became a client keeps its client; any other status has none
    const save = () => update.mutate(
        { status, note: note.trim() || null, clientId: status === "became_client" ? enquiry.clientId : null },
        { onSuccess: () => toast({ text: "Enquiry saved", icon: "checkCircle" }) },
    );

    const madeClient = (clientId: number) => update.mutate(
        { status: "became_client", note: note.trim() || null, clientId },
        { onSuccess: () => { setStatus("became_client"); toast({ text: "The enquiry became a client", icon: "checkCircle" }); } },
    );

    // became_client is set by Make a client, never chosen by hand
    const options = (Object.keys(LEAD_STATUS) as EnquiryStatus[])
        .filter((s) => s !== "became_client" || enquiry.status === "became_client")
        .map((s) => ({ value: s, label: LEAD_STATUS[s].label }));

    return (
        <>
            <Modal size="md" title={enquiry.name} onClose={onClose}
                sub={`The website's contact form · Sent ${fmtDateY(enquiry.receivedAt)}, ${fmtTime(enquiry.receivedAt)}`}
                foot={
                    <>
                        <div className="grow">{update.error ? <span className="err" role="alert"><Icon name="alert" /><ErrorMessage error={update.error} /></span> : null}</div>
                        {enquiry.clientId == null && <MakeOpportunity record={{ websiteEnquiryId: enquiry.id }} source="enquiry" known={{ organisation: enquiry.name }} />}
                        {canMakeClient && (
                            businesses.length === 1
                                ? <button type="button" className="btn" disabled={update.isPending} onClick={() => setMaking(businesses[0])}><Icon name="userPlus" />Make a client</button>
                                : businesses.map((d) => (
                                    <button key={d} type="button" className="btn" disabled={update.isPending} onClick={() => setMaking(d)}>
                                        <Icon name="userPlus" />Make {/^[AEIOU]/.test(DOMAIN_LABEL[d]) ? "an" : "a"} {DOMAIN_LABEL[d]} client
                                    </button>
                                ))
                        )}
                        <button type="button" className="btn" onClick={onClose}>Close</button>
                        <button type="button" className="btn btn-primary" disabled={!changed || update.isPending} onClick={save}>Save</button>
                    </>
                }>
                <dl className="stack" style={{ gap: 8 }}>
                    <div><dt className="muted">Email</dt><dd><a className="link" href={`mailto:${enquiry.email}`}>{enquiry.email}</a></dd></div>
                    <div><dt className="muted">Phone</dt><dd>{enquiry.phone ? <a className="link" href={`tel:${enquiry.phone}`}>{enquiry.phone}</a> : "–"}</dd></div>
                    <div><dt className="muted">Message</dt><dd className="post-card-text">{enquiry.message}</dd></div>
                    <div>
                        <dt className="muted">Arrived by</dt>
                        <dd>
                            {arrivedBy(enquiry)}
                            {enquiry.campaignId != null && <> · <Link className="link" to={`/social/campaigns/${enquiry.campaignId}`}>Open the campaign</Link></>}
                            {!enquiry.platform && <div className="muted">Only a visitor who came by one of Hourline's tagged links can be traced. This one may still have come from social media.</div>}
                        </dd>
                    </div>
                    {enquiry.clientId != null && <div><dt className="muted">Client</dt><dd><ClientLink id={enquiry.clientId} /></dd></div>}
                    {enquiry.handledBy && <div><dt className="muted">Handled by</dt><dd>{enquiry.handledBy}{enquiry.handledAt && `, ${fmtDateY(enquiry.handledAt)}`}</dd></div>}
                </dl>
                <div className="grid g-2 mt">
                    <div className="field">
                        <label className="label" htmlFor="enquiry-status">Status</label>
                        <Select id="enquiry-status" value={status} options={options} onChange={setStatus} aria-label="Status" disabled={enquiry.status === "became_client"} />
                    </div>
                </div>
                <div className="field mt-s">
                    <label className="label" htmlFor="enquiry-note">Note</label>
                    <AutoGrowTextarea id="enquiry-note" className="textarea" minRows={2} maxRows={8} value={note} maxLength={MAX_NOTE}
                        placeholder="Optional - what was said, when to call back" onChange={(e) => setNote(e.target.value)} />
                </div>
                {enquiry.deletedOn && <p className="muted mt-s">These details are deleted on {fmtDateY(enquiry.deletedOn)} unless the enquiry becomes a client first.</p>}
            </Modal>
            {making && (
                <ClientModal domain={making} prefillName={enquiry.name} prefillContacts={{ email: enquiry.email, phone: enquiry.phone }}
                    prefillSource={enquiry.platform ?? "website"}
                    onClose={(saved) => { setMaking(null); if (saved) madeClient(saved.id); }} />
            )}
        </>
    );
}

/** The client an enquiry became, linked when the caller may open it. */
function ClientLink({ id }: { id: number }) {
    const permissions = usePermissions();
    const client = useClient(permissions.has(P.CLIENT_VIEW) ? id : null);
    const c = client.data;
    if (!c) return <span>A client</span>;
    return permissions.canSeeDomain(c.domain) && canOpen(permissions, c.domain, `clients/${c.id}`)
        ? <Link className="link" to={`/${c.domain}/clients/${c.id}`}>{c.displayName}</Link>
        : <span>{c.displayName}</span>;
}
