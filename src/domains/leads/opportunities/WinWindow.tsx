import { useState } from "react";
import { P } from "@/app/permissions/codes";
import { usePermissions } from "@/app/permissions/usePermissions";
import ClientModal from "@/domains/shared/clients/ClientModal";
import ClientPicker from "@/domains/shared/clients/ClientPicker";
import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import { toast } from "@/shared/components/Feedback/toast";
import Field from "@/shared/components/Forms/Field";
import { Segmented } from "@/shared/components/Forms/Filters";
import Modal from "@/shared/components/Overlays/Modal";
import { DOMAIN_LABEL } from "@/shared/format/labels";
import Icon from "@/shared/icons/Icon";
import { useWinOpportunity, type Opportunity } from "./opportunitiesApi";

/**
 * Marking an opportunity as won, with the client it became: one the company has already, or a new one in the usual
 * client form, filled in from what the board knows.
 */
export default function WinWindow({ opportunity, onClose }: { opportunity: Opportunity; onClose: () => void }) {
    const permissions = usePermissions();
    const win = useWinOpportunity(opportunity.summary.id);
    const businesses = permissions.visibleDomains;
    const [business, setBusiness] = useState(businesses[0]);
    const [clientId, setClientId] = useState<number | null>(null);
    const [making, setMaking] = useState(false);
    const o = opportunity.summary;
    const contact = opportunity.contact;
    // a private person's work is under their own name, which isn't an organisation
    const organisation = contact?.name && contact.name !== o.organisation ? o.organisation : undefined;

    const save = (client: number) => win.mutate(client, { onSuccess: () => { toast({ text: "Won", icon: "checkCircle" }); onClose(); } });

    return (
        <>
            <Modal size="md" title="Mark it as won" sub="Choose the client it became, or add them." onClose={onClose}
                foot={
                    <>
                        <div className="grow">{win.error ? <span className="err" role="alert"><Icon name="alert" /><ErrorMessage error={win.error} /></span> : null}</div>
                        <button type="button" className="btn" onClick={onClose}>Cancel</button>
                        <button type="button" className="btn btn-primary" disabled={clientId == null || win.isPending} onClick={() => clientId != null && save(clientId)}>Mark as won</button>
                    </>
                }>
                <div className="stack" style={{ gap: 14 }}>
                    {businesses.length > 1 && (
                        <Segmented value={business} onChange={(d) => { setBusiness(d); setClientId(null); }} aria-label="Business"
                            options={businesses.map((d) => ({ value: d, label: DOMAIN_LABEL[d] }))} />
                    )}
                    <Field id="opp-client" label="Client" hint="Their projects and invoices start from the client's page.">
                        <ClientPicker key={business} domain={business} value={clientId} onChange={setClientId}
                            onCreate={permissions.has(P.CLIENT_CREATE) ? () => setMaking(true) : undefined} />
                    </Field>
                </div>
            </Modal>
            {making && (
                <ClientModal domain={business} prefillName={contact?.name ?? o.organisation} prefillOrganisation={organisation}
                    prefillCountry={o.market} prefillContacts={{ email: contact?.email, phone: contact?.phone }}
                    onClose={(saved) => {
                        setMaking(false);
                        // chosen here too, so a win that fails is tried again on the same client
                        if (saved) { setClientId(saved.id); save(saved.id); }
                    }} />
            )}
        </>
    );
}
