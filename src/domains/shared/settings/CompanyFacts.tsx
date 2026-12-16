import { useState } from "react";
import { loadFailed } from "@/api/queryState";
import { usePermissions } from "@/app/permissions/usePermissions";
import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { FieldError } from "@/shared/components/Forms/Field";
import { Segmented } from "@/shared/components/Forms/Filters";
import Select from "@/shared/components/Forms/Select";
import { DOMAIN_LABEL } from "@/shared/format/labels";
import Icon from "@/shared/icons/Icon";
import { FACT_MAX, useCompanyFacts, useRemoveCompanyFact, useSaveCompanyFact, type CompanyFact, type FactAudience } from "./companyFactsApi";
import { saved } from "./settingsToasts";

const WHOLE_COMPANY = "company";

/** Who a fact is told to, in words. */
function told(fact: CompanyFact) {
    const who = fact.audience === "money" ? "Only those who see the money" : "Everyone who uses Proton";
    return fact.domain ? `${who}, in ${DOMAIN_LABEL[fact.domain] ?? fact.domain}` : who;
}

/**
 * What Proton knows about the company: standing facts it tells, in every chat, to everyone each is for. Those who
 * manage the company's settings add and remove them (Proton can propose one too, for them to confirm); everyone else
 * who uses Proton sees the ones it tells them.
 */
export default function CompanyFactsPanel() {
    const facts = useCompanyFacts();
    const remove = useRemoveCompanyFact();
    const [adding, setAdding] = useState(false);
    const canManage = facts.data?.canManage ?? false;

    return (
        <div className="panel" style={{ marginTop: 14 }}>
            <div className="panel-head">
                <div>
                    <div className="panel-title">What Proton knows about the company</div>
                    <div className="panel-sub">
                        {canManage
                            ? "Standing facts Proton tells everyone they are for, in every chat: how the company works, its policies, the rates you set. Never anyone's pay or a password."
                            : "Standing facts about the company that Proton tells you, saved by those who manage the company's settings."}
                    </div>
                </div>
                {canManage && !adding && <div className="panel-tools"><button className="btn btn-sm" onClick={() => setAdding(true)}><Icon name="plus" />Add a fact</button></div>}
            </div>
            <div className="panel-body">
                {loadFailed(facts) ? <LoadError error={facts.error} retry={() => facts.refetch()} what="what Proton knows about the company" />
                    : !facts.data ? <SkeletonLines lines={3} /> : (
                        <>
                            {adding && <NewFact onDone={() => setAdding(false)} />}
                            {facts.data.facts.length === 0 && !adding && <p className="muted">
                                {canManage ? "Nothing yet. Add a fact, or ask Proton to remember something for the company." : "Nothing yet."}
                            </p>}
                            {facts.data.facts.length > 0 && (
                                <ul className="proton-memory-list">
                                    {facts.data.facts.map((f) => (
                                        <li key={f.id}>
                                            <span>
                                                <span dir="auto">{f.text}</span>
                                                <span className="muted" style={{ display: "block", fontSize: 12 }}>
                                                    {told(f)}{f.savedBy && ` · saved by ${f.savedBy}`}
                                                </span>
                                            </span>
                                            {canManage && (
                                                <button className="btn btn-sm btn-quiet" disabled={remove.isPending} aria-label={`Remove "${f.text}"`}
                                                    onClick={() => remove.mutate(f.id, { onSuccess: saved("Fact removed", "Proton no longer tells it to anyone") })}>
                                                    Remove
                                                </button>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            )}
                            {canManage && <p className="muted" style={{ fontSize: 12 }}>{facts.data.facts.length} of {facts.data.maxFacts} facts.</p>}
                            {remove.error != null && <p className="err" role="alert"><ErrorMessage error={remove.error} /></p>}
                        </>
                    )}
            </div>
        </div>
    );
}

/** A new fact: its words, who it is told to, and the area it belongs to. */
function NewFact({ onDone }: { onDone: () => void }) {
    const save = useSaveCompanyFact();
    const permissions = usePermissions();
    const [text, setText] = useState("");
    const [audience, setAudience] = useState<FactAudience>("everyone");
    const [area, setArea] = useState(WHOLE_COMPANY);
    const [touched, setTouched] = useState(false);
    const typed = text.trim();
    const error = (touched && !typed && "Write the fact.") || (typed.length > FACT_MAX && `At most ${FACT_MAX} characters.`) || undefined;

    const areas = [
        ...permissions.visibleDomains,
        ...(permissions.hasWebsiteArea ? ["website"] : []),
        ...(permissions.hasSocialArea ? ["social"] : []),
        ...(permissions.hasLeadsArea ? ["leads"] : []),
        ...(permissions.hasTalentArea ? ["talent"] : []),
    ];

    function submit() {
        setTouched(true);
        if (!typed || typed.length > FACT_MAX) return;
        save.mutate({ text: typed, audience, domain: area === WHOLE_COMPANY ? null : area },
            { onSuccess: () => { saved("Fact saved", "Proton tells it from the next question on")(); onDone(); } });
    }

    return (
        <div style={{ marginBottom: 12 }}>
            <textarea className="textarea" rows={2} aria-label="The fact" placeholder="We never take projects in the South." value={text}
                maxLength={FACT_MAX + 40} onChange={(e) => setText(e.target.value)} />
            <FieldError message={error} />
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 8 }}>
                <Segmented aria-label="Told to" value={audience} onChange={setAudience} options={[
                    { value: "everyone", label: "Everyone" },
                    { value: "money", label: "Only those who see the money" },
                ]} />
                <Select className="select sm" style={{ width: 170 }} aria-label="Area" value={area} onChange={setArea}
                    options={[{ value: WHOLE_COMPANY, label: "The whole company" }, ...areas.map((d) => ({ value: d, label: DOMAIN_LABEL[d] ?? d }))]} />
                <button className="btn btn-sm btn-primary" disabled={save.isPending} onClick={submit}>Save</button>
                <button className="btn btn-sm btn-quiet" onClick={onDone}>Cancel</button>
            </div>
            {save.error != null && <p className="err" role="alert"><ErrorMessage error={save.error} /></p>}
        </div>
    );
}
