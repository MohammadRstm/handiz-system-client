import { useState } from "react";
import { toApiError } from "@/api/errors";
import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import { toast } from "@/shared/components/Feedback/toast";
import AutoGrowTextarea from "@/shared/components/Forms/AutoGrowTextarea";
import Field from "@/shared/components/Forms/Field";
import Select from "@/shared/components/Forms/Select";
import Modal from "@/shared/components/Overlays/Modal";
import { useFormErrors } from "@/shared/hooks/useFormErrors";
import Icon from "@/shared/icons/Icon";
import { NextStepFields } from "./OpportunityForm";
import { LOST_REASON, MAX, STAGE, isOpenStage, useMoveOpportunity, type Opportunity, type OpportunityLostReason, type OpportunityStage } from "./opportunitiesApi";

/**
 * Moving an opportunity to another stage, with what was said and what happens next. Losing it asks why instead, and
 * leaves nothing to do next. Winning is its own window, since it names a client.
 */
export default function MoveWindow({ opportunity, to, onClose }: { opportunity: Opportunity; to: OpportunityStage; onClose: () => void }) {
    const o = opportunity.summary;
    const move = useMoveOpportunity(o.id);
    const errors = useFormErrors();
    const [note, setNote] = useState("");
    const [reason, setReason] = useState<OpportunityLostReason | "">("");
    const [nextStep, setNextStep] = useState(o.nextStep ?? "");
    const [nextStepOn, setNextStepOn] = useState(o.nextStepOn ?? "");
    const lost = to === "lost";
    const reasonProblem = lost && !reason ? "Say why it was lost." : null;
    const stepProblem = !lost && nextStepOn && !nextStep.trim() ? "Say what the next step is, or take its date away." : null;
    const stepChanged = nextStep.trim() !== (o.nextStep ?? "") || nextStepOn !== (o.nextStepOn ?? "");
    const fields = move.error ? toApiError(move.error).fieldErrors : {};
    const label = STAGE[to].label;

    function submit() {
        if (reasonProblem || stepProblem) return errors.tried();
        move.mutate({
            stage: to, lostReason: lost ? reason || null : null, note: note.trim() || null,
            nextStep: !lost && stepChanged ? { text: nextStep.trim() || null, on: nextStepOn || null } : null,
        }, { onSuccess: () => { toast({ text: lost ? "Marked as lost" : `Moved to ${label}`, icon: "checkCircle" }); onClose(); } });
    }

    return (
        <Modal size="md" title={lost ? "Mark it as lost" : `${isOpenStage(o.stage) ? "Move to" : "Open again at"} ${label}`} sub={STAGE[to].hint} onClose={onClose}
            foot={
                <>
                    <div className="grow">{move.error && Object.keys(fields).length === 0 ? <span className="err" role="alert"><Icon name="alert" /><ErrorMessage error={move.error} /></span> : null}</div>
                    <button type="button" className="btn" onClick={onClose}>Cancel</button>
                    <button type="button" className="btn btn-primary" disabled={move.isPending} onClick={submit}>{lost ? "Mark as lost" : isOpenStage(o.stage) ? "Move it" : "Open it again"}</button>
                </>
            }>
            <div className="stack" style={{ gap: 14 }}>
                {lost && (
                    <Field id="opp-reason" label="Why" required error={errors.show("reason", reasonProblem) ?? fields.lostReason}>
                        <Select id="opp-reason" aria-label="Why" value={reason} onChange={setReason}
                            options={[...(reason === "" ? [{ value: "" as const, label: "Choose a reason" }] : []),
                                ...(Object.keys(LOST_REASON) as OpportunityLostReason[]).map((r) => ({ value: r, label: LOST_REASON[r] }))]} />
                    </Field>
                )}
                <Field id="opp-move-note" label="What happened" error={fields.note}>
                    <AutoGrowTextarea id="opp-move-note" className="textarea" dir="auto" minRows={2} maxRows={8} value={note} maxLength={MAX.note} placeholder="Optional" onChange={(e) => setNote(e.target.value)} />
                </Field>
                {!lost && (
                    <NextStepFields text={nextStep} on={nextStepOn} setText={setNextStep} setOn={setNextStepOn} onBlur={errors.touch("nextStep")}
                        error={errors.show("nextStep", stepProblem) ?? fields["nextStep.text"]} />
                )}
            </div>
        </Modal>
    );
}
