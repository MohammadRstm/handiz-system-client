import { useState } from "react";
import { toApiError } from "@/api/errors";
import Panel from "@/shared/components/Data/Panel";
import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import { toast } from "@/shared/components/Feedback/toast";
import AmountField from "@/shared/components/Forms/AmountField";
import { FieldError } from "@/shared/components/Forms/Field";
import Modal from "@/shared/components/Overlays/Modal";
import Icon from "@/shared/icons/Icon";
import { useAskedWindow } from "../useAskedWindow";
import { fmtAdMoney, useSaveAdCaps, type AdCaps } from "./adsApi";

/** The caps on what boosts may plan to spend, with this month's planned and real spend. */
export default function CapsPanel({ caps }: { caps: AdCaps }) {
    const [editing, setEditing] = useState(false);
    // ?caps=1 (from Proton) opens the caps window, as Change caps does
    const [askedCaps, clearCaps] = useAskedWindow("caps", true);
    const cap = (value: number | null) => (value == null ? "No cap" : fmtAdMoney(value, caps.currency));
    return (
        <Panel spot="ads_caps" title="Spending caps" sub="A boost that would plan past either cap is refused. Failed and refused boosts don't count."
            tools={<button type="button" className="btn btn-sm" onClick={() => setEditing(true)}><Icon name="edit" />Change caps</button>}>
            <dl className="sa-facts" style={{ flexWrap: "wrap" }} aria-label="Spending caps">
                <div><dt>Per boost</dt><dd>{cap(caps.perBoost)}</dd></div>
                <div><dt>Per month</dt><dd>{cap(caps.perMonth)}</dd></div>
                <div><dt>Planned this month</dt><dd>{fmtAdMoney(caps.plannedThisMonth, caps.currency)}</dd></div>
                <div><dt>Spent this month</dt><dd>{fmtAdMoney(caps.spentThisMonth, caps.currency)}</dd></div>
            </dl>
            {(editing || askedCaps) && <CapsWindow caps={caps} onClose={() => { setEditing(false); clearCaps(); }} />}
        </Panel>
    );
}

function CapsWindow({ caps, onClose }: { caps: AdCaps; onClose: () => void }) {
    const save = useSaveAdCaps();
    const [perBoost, setPerBoost] = useState<number | null>(caps.perBoost);
    const [perMonth, setPerMonth] = useState<number | null>(caps.perMonth);
    const fields = save.error ? toApiError(save.error).fieldErrors : {};
    const currency = caps.currency ?? "USD";

    async function submit() {
        try {
            // an empty box (or 0) is no cap
            await save.mutateAsync({ perBoost: perBoost || null, perMonth: perMonth || null });
            toast({ text: "Caps saved", icon: "checkCircle" });
            onClose();
        } catch {
            // the answer is shown in the window
        }
    }

    return (
        <Modal title="Spending caps" sub="In the ad account's currency. Leave a box empty for no cap." onClose={onClose}
            foot={
                <>
                    <div className="grow">{save.error && Object.keys(fields).length === 0 ? <span className="err" role="alert"><Icon name="alert" /><ErrorMessage error={save.error} /></span> : null}</div>
                    <button type="button" className="btn" onClick={onClose}>Cancel</button>
                    <button type="button" className="btn btn-primary" disabled={save.isPending} onClick={() => void submit()}>Save caps</button>
                </>
            }>
            <div className="grid g-2">
                <div className="field">
                    <label className="label" htmlFor="cap-boost">Per boost</label>
                    <AmountField id="cap-boost" value={perBoost} onChange={(v) => setPerBoost(v || null)} currency={currency} currencies={false} placeholder="No cap" />
                    <FieldError message={fields.perBoost} />
                </div>
                <div className="field">
                    <label className="label" htmlFor="cap-month">Per month</label>
                    <AmountField id="cap-month" value={perMonth} onChange={(v) => setPerMonth(v || null)} currency={currency} currencies={false} placeholder="No cap" />
                    <FieldError message={fields.perMonth} />
                </div>
            </div>
            <p className="hint mt-s">A boost plans its total budget, or its daily budget times its days. The month counts every boost started in it.</p>
        </Modal>
    );
}
