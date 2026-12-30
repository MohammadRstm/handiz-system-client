import { useState } from "react";
import { toApiError } from "@/api/errors";
import { useCurrentUser } from "@/app/session/useSession";
import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import { toast } from "@/shared/components/Feedback/toast";
import CountrySelect from "@/shared/components/Forms/CountrySelect";
import DateInput from "@/shared/components/Forms/DateInput";
import Field from "@/shared/components/Forms/Field";
import { Segmented } from "@/shared/components/Forms/Filters";
import Select from "@/shared/components/Forms/Select";
import Modal from "@/shared/components/Overlays/Modal";
import { useFormErrors } from "@/shared/hooks/useFormErrors";
import Icon from "@/shared/icons/Icon";
import { LEAD_SERVICE, type LeadService } from "../leadSearchApi";
import {
    MAX, OPEN_STAGES, SOURCE, STAGE, TYPED_SOURCES, isTypedSource, useCreateOpportunity, useOpportunityOwners, useUpdateOpportunity,
    type Opportunity, type OpportunityDetails, type OpportunityRecord, type OpportunitySource, type OpportunityStage,
} from "./opportunitiesApi";

type Props = {
    /** The opportunity to change; a new one when absent. */
    opportunity?: Opportunity;
    /** The lead, enquiry or ad lead a new one is made from, with what is known of it. */
    from?: { record: OpportunityRecord; source: OpportunitySource; known: Partial<OpportunityDetails> };
    onClose: (saved?: Opportunity) => void;
};

/**
 * A new opportunity, by hand or from a record, or the details and owner of one that is there (opportunity:manage). What
 * happens next is set with a new one here, and on its own page afterwards.
 */
export default function OpportunityForm({ opportunity, from, onClose }: Props) {
    const me = useCurrentUser();
    const owners = useOpportunityOwners();
    const create = useCreateOpportunity();
    const update = useUpdateOpportunity(opportunity?.summary.id ?? 0);
    const saving = opportunity ? update : create;
    const errors = useFormErrors();
    const was = opportunity ? { ...opportunity.summary, introducedBy: opportunity.introducedBy } : from?.known;
    const [name, setName] = useState(shortened(was?.name ?? ""));
    const [organisation, setOrganisation] = useState(was?.organisation ?? "");
    const [service, setService] = useState<LeadService | "">(was?.service ?? "");
    const [market, setMarket] = useState(was?.market ?? "");
    const [city, setCity] = useState(was?.city ?? "");
    const [source, setSource] = useState<OpportunitySource | "">(opportunity?.summary.source ?? from?.source ?? "");
    const [introducedBy, setIntroducedBy] = useState(was?.introducedBy ?? "");
    const [ownerId, setOwnerId] = useState(opportunity?.summary.owner.id ?? me.id);
    const [stage, setStage] = useState<OpportunityStage>("research");
    const [nextStep, setNextStep] = useState("");
    const [nextStepOn, setNextStepOn] = useState("");
    const fields = saving.error ? toApiError(saving.error).fieldErrors : {};

    // a record says for itself how it was found
    const typedSource = source === "" || isTypedSource(source);
    const problems = {
        name: !name.trim() ? "Say what the work is, such as New primary school campus." : null,
        organisation: !organisation.trim() ? "Say who the work is for." : null,
        source: !source ? "Say how it was found." : null,
        nextStep: nextStepOn && !nextStep.trim() ? "Say what the next step is, or take its date away." : null,
    };
    const ok = Object.values(problems).every((p) => p == null);

    // the owner still shows while the list loads, and when they can no longer see the board
    const owner = opportunity?.summary.owner ?? { id: me.id, name: `${me.firstName} ${me.lastName}` };
    const people = owners.data?.items ?? [];
    const ownerOptions = [...people, ...(people.some((o) => o.id === owner.id) ? [] : [owner])]
        .map((o) => ({ value: String(o.id), label: o.id === me.id ? `${o.name} (you)` : o.name }));

    function submit() {
        if (!ok) return errors.tried();
        const details: OpportunityDetails = {
            name: name.trim(), organisation: organisation.trim(), service: service || null, market: market || null, city: city.trim() || null,
            source: typedSource ? source || null : null, introducedBy: introducedBy.trim() || null,
        };
        const saved = (text: string) => (o: Opportunity) => {
            toast({ text, icon: "checkCircle" });
            onClose(o);
        };
        if (opportunity) {
            update.mutate({ details, ownerId: ownerId === opportunity.summary.owner.id ? null : ownerId, nextStep: null }, { onSuccess: saved("Opportunity saved") });
            return;
        }
        create.mutate({
            leadId: null, websiteEnquiryId: null, socialLeadId: null, ...from?.record,
            details, ownerId, stage, nextStep: nextStep.trim() ? { text: nextStep.trim(), on: nextStepOn || null } : null,
        }, { onSuccess: saved("Opportunity added") });
    }

    return (
        <Modal size="md" title={opportunity ? "Edit the opportunity" : from ? "Make an opportunity" : "New opportunity"} onClose={() => onClose()}
            sub={opportunity ? undefined : "Work the company is trying to win. Everyone who can see the board sees it."}
            foot={
                <>
                    <div className="grow">{saving.error && Object.keys(fields).length === 0 ? <span className="err" role="alert"><Icon name="alert" /><ErrorMessage error={saving.error} /></span> : null}</div>
                    <button type="button" className="btn" onClick={() => onClose()}>Cancel</button>
                    <button type="button" className="btn btn-primary" disabled={saving.isPending} onClick={submit}>{opportunity ? "Save" : "Add"}</button>
                </>
            }>
            <div className="stack" style={{ gap: 14 }}>
                <Field id="opp-name" label="The work" required error={errors.show("name", problems.name) ?? fields["details.name"]}>
                    <input id="opp-name" className="input" dir="auto" value={name} maxLength={MAX.name} placeholder="New primary school campus"
                        onBlur={errors.touch("name")} onChange={(e) => setName(e.target.value)} />
                </Field>
                <div className="grid g-2">
                    <Field id="opp-organisation" label="Company or person" required error={errors.show("organisation", problems.organisation) ?? fields["details.organisation"]}>
                        <input id="opp-organisation" className="input" dir="auto" value={organisation} maxLength={MAX.organisation} placeholder="Cedar School"
                            onBlur={errors.touch("organisation")} onChange={(e) => setOrganisation(e.target.value)} />
                    </Field>
                    <Field id="opp-service" label="Service" error={fields["details.service"]}>
                        <Select id="opp-service" aria-label="Service" value={service} onChange={setService}
                            options={[{ value: "" as const, label: "Not set" }, ...(Object.keys(LEAD_SERVICE) as LeadService[]).map((s) => ({ value: s, label: LEAD_SERVICE[s] }))]} />
                    </Field>
                    <Field id="opp-market" label="Country" error={fields["details.market"]}>
                        <CountrySelect id="opp-market" aria-label="Country" value={market} onChange={setMarket} />
                    </Field>
                    <Field id="opp-city" label="City" error={fields["details.city"]}>
                        <input id="opp-city" className="input" dir="auto" value={city} maxLength={MAX.city} placeholder="Optional" onChange={(e) => setCity(e.target.value)} />
                    </Field>
                    <Field id="opp-source" label="How it was found" required={typedSource} error={errors.show("source", problems.source) ?? fields["details.source"]}>
                        {typedSource ? (
                            <Select id="opp-source" aria-label="How it was found" value={source} onChange={setSource}
                                options={[...(source === "" ? [{ value: "" as const, label: "Choose" }] : []), ...TYPED_SOURCES.map((s) => ({ value: s, label: SOURCE[s] }))]} />
                        ) : <input id="opp-source" className="input" value={SOURCE[source]} readOnly />}
                    </Field>
                    <Field id="opp-introduced" label="Introduced by" error={fields["details.introducedBy"]}>
                        <input id="opp-introduced" className="input" dir="auto" value={introducedBy} maxLength={MAX.introducedBy} placeholder="Optional" onChange={(e) => setIntroducedBy(e.target.value)} />
                    </Field>
                </div>
                <Field id="opp-owner" label="Owner" error={fields.ownerId} hint="Who moves it forward. Anyone who can see the board can own one.">
                    <Select id="opp-owner" aria-label="Owner" value={String(ownerId)} options={ownerOptions} onChange={(id) => setOwnerId(Number(id))} />
                </Field>
                {!opportunity && (
                    <>
                        <Field id="opp-stage" label="Stage" hint={STAGE[stage].hint} error={fields.stage}>
                            <Segmented value={stage} onChange={setStage} aria-label="Stage" options={OPEN_STAGES.map((s) => ({ value: s as OpportunityStage, label: STAGE[s].label }))} />
                        </Field>
                        <NextStepFields text={nextStep} on={nextStepOn} setText={setNextStep} setOn={setNextStepOn} onBlur={errors.touch("nextStep")}
                            error={errors.show("nextStep", problems.nextStep) ?? fields["nextStep.text"]} />
                    </>
                )}
            </div>
        </Modal>
    );
}

/** A lead's own description can be longer than a name may be: what fits of it, up to a whole word. */
const shortened = (name: string) => (name.length <= MAX.name ? name : name.slice(0, MAX.name + 1).replace(/\s+\S*$/, "").slice(0, MAX.name));

type NextStepProps = {
    text: string;
    on: string;
    setText: (text: string) => void;
    setOn: (on: string) => void;
    onBlur?: () => void;
    error?: string;
};

/** What happens next and by when, as every window of the board asks for it. */
export function NextStepFields({ text, on, setText, setOn, onBlur, error }: NextStepProps) {
    return (
        <div className="grid g-8-4">
            <Field id="opp-next" label="Next step" error={error}>
                <input id="opp-next" className="input" dir="auto" value={text} maxLength={MAX.nextStep} placeholder="Call the school's office" onBlur={onBlur} onChange={(e) => setText(e.target.value)} />
            </Field>
            <Field id="opp-next-on" label="By">
                <DateInput id="opp-next-on" aria-label="By" value={on} onChange={setOn} placeholder="Optional" />
            </Field>
        </div>
    );
}
