import { useState } from "react";
import { toApiError } from "@/api/errors";
import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import { toast } from "@/shared/components/Feedback/toast";
import Field from "@/shared/components/Forms/Field";
import PhoneField from "@/shared/components/Forms/PhoneField";
import Modal from "@/shared/components/Overlays/Modal";
import { useFormErrors } from "@/shared/hooks/useFormErrors";
import Icon from "@/shared/icons/Icon";
import { isEmail } from "@/shared/utils/email";
import { MAX, useSaveOpportunityContact, type Opportunity } from "./opportunitiesApi";

/** The person to talk to about an opportunity. Emptying every box takes their details off. */
export default function ContactWindow({ opportunity, onClose }: { opportunity: Opportunity; onClose: () => void }) {
    const was = opportunity.contact;
    const save = useSaveOpportunityContact(opportunity.summary.id);
    const errors = useFormErrors();
    const [name, setName] = useState(was?.name ?? "");
    const [role, setRole] = useState(was?.role ?? "");
    const [email, setEmail] = useState(was?.email ?? "");
    const [phone, setPhone] = useState(was?.phone ?? "");
    const fields = save.error ? toApiError(save.error).fieldErrors : {};
    const emailProblem = email.trim() && !isEmail(email) ? "Enter an email like name@company.com." : null;

    function submit() {
        if (emailProblem) return errors.tried();
        const body = { name: name.trim() || null, role: role.trim() || null, email: email.trim() || null, phone: phone.trim() || null };
        const empty = Object.values(body).every((v) => v == null);
        save.mutate(body, { onSuccess: () => { toast({ text: empty ? "Their details were taken off" : "Contact saved", icon: "checkCircle" }); onClose(); } });
    }

    return (
        <Modal size="md" title="Who to talk to" onClose={onClose}
            sub="Keep only what is needed to reach them about this work. Everyone who can see the board sees it."
            foot={
                <>
                    <div className="grow">{save.error && Object.keys(fields).length === 0 ? <span className="err" role="alert"><Icon name="alert" /><ErrorMessage error={save.error} /></span> : null}</div>
                    <button type="button" className="btn" onClick={onClose}>Cancel</button>
                    <button type="button" className="btn btn-primary" disabled={save.isPending} onClick={submit}>Save</button>
                </>
            }>
            <div className="grid g-2">
                <Field id="opp-contact-name" label="Name" error={fields.name}>
                    <input id="opp-contact-name" className="input" dir="auto" value={name} maxLength={MAX.contactName} onChange={(e) => setName(e.target.value)} />
                </Field>
                <Field id="opp-contact-role" label="Role" error={fields.role}>
                    <input id="opp-contact-role" className="input" dir="auto" value={role} maxLength={MAX.contactRole} placeholder="Optional - e.g. Head of facilities" onChange={(e) => setRole(e.target.value)} />
                </Field>
                <Field id="opp-contact-email" label="Email" error={errors.show("email", emailProblem) ?? fields.email}>
                    <input id="opp-contact-email" className="input" type="email" value={email} maxLength={MAX.email} placeholder="Optional" onBlur={errors.touch("email")} onChange={(e) => setEmail(e.target.value)} />
                </Field>
                <Field id="opp-contact-phone" label="Phone" error={fields.phone}>
                    <PhoneField id="opp-contact-phone" value={phone} placeholder="Optional" onChange={setPhone} />
                </Field>
            </div>
        </Modal>
    );
}
