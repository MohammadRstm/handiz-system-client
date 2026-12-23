import { useState } from "react";
import { toApiError } from "@/api/errors";
import { toast } from "@/shared/components/Feedback/toast";
import AutoGrowTextarea from "@/shared/components/Forms/AutoGrowTextarea";
import { FieldError } from "@/shared/components/Forms/Field";
import GroupedNumberInput from "@/shared/components/Forms/GroupedNumberInput";
import { Segmented } from "@/shared/components/Forms/Filters";
import Modal from "@/shared/components/Overlays/Modal";
import MenuButton from "@/shared/components/Overlays/MenuButton";
import { AMOUNT, BOQ_PERCENT } from "@/shared/format/limits";
import { money } from "@/shared/format/money";
import { fmtDateY } from "@/shared/format/time";
import { useFormErrors } from "@/shared/hooks/useFormErrors";
import Icon from "@/shared/icons/Icon";
import { cx } from "@/shared/utils/cx";
import { useBoqAccess } from "./boqAccess";
import { AgreeBoqModal, WithdrawBoqModal } from "./BoqAgreementModals";
import { draftOf, fitSigned, hasProblems, isDirty, lineUsed, problemsOf, requestOf, withBlankLines, withNewLine, withServerProblems, type Draft, type LineDraft } from "./boqDraft";
import { BoqDeliveries, BoqTotals } from "./BoqFigures";
import BoqLinesTable from "./BoqLinesTable";
import BoqReferences from "./BoqReferences";
import { useBoqLinks } from "./boqLinks";
import { agreeBlock, agreedClient, boqErrorMessage, boqTotal, changesByLine, emptyBlock, isNotChosen, KIND_LABEL, removedLines, withdrawBlock } from "./boqRules";
import { BOQ_MAX_LINES, BOQ_REASON_MAX, BOQ_TITLE_MAX, downloadBoqPdf, printBoqPdf, useBoq, useBoqs, useDeleteBoq, useDuplicateBoq, useKeepBoqChanges, useSaveBoq, useSubmitBoq, useWithdrawBoqSubmission, type Boq, type BoqAdjustmentType, type BoqSite } from "./boqsApi";
import CopyLinesModal from "./CopyLinesModal";
import SendBoqModal from "./SendBoqModal";

type Dialog = "agree" | "withdraw" | "send" | "copy" | "delete" | "submit" | null;

const SAVE_FIRST = "Save your changes first.";

/**
 * A BOQ, VO or internal draft to read or write: its title and reason, its lines (the work, typed like the expenses
 * sheet into blank rows that are left out when it is saved, then the permits, which carry no supervision or TVA), the
 * work's adjustment and its figures, worked out as it is typed. An agreed BOQ opens read-only.
 */
export default function BoqSheet({ project, boq, onClose }: { project: BoqSite; boq: Boq; onClose: () => void }) {
    const access = useBoqAccess(project);
    const links = useBoqLinks();
    const list = useBoqs(project.id, true).data;
    const save = useSaveBoq(project.id, boq.id);
    const duplicate = useDuplicateBoq();
    const remove = useDeleteBoq(project.id);
    const submitDraft = useSubmitBoq(project.id);
    const withdrawDraft = useWithdrawBoqSubmission(project.id);
    const keepChanges = useKeepBoqChanges(project.id);
    const errors = useFormErrors();
    // blank rows to type into, for whoever can change it
    const draftFor = (from: Boq) => { const d = draftOf(from); return access.canEdit(from) ? { ...d, lines: withBlankLines(d.lines) } : d; };
    const [draft, setDraft] = useState(() => draftFor(boq));
    // the save the draft started from: sent with the next save, so it can't undo one made since by someone else
    const [startedFrom, setStartedFrom] = useState(boq.updatedAt);
    // ?boqsend=1 opens the send window at once, when this person may send it and it can be sent
    const [dialog, setDialog] = useState<Dialog>(() => (links.sending && access.canDecide(boq) && !emptyBlock(boq) ? "send" : null));
    const reload = useBoq(project.id, boq.id);

    const name = boq.number ?? boq.title;
    const editable = access.canEdit(boq);
    const dirty = editable && isDirty(draft, boq);
    const problems = problemsOf(draft, boq.kind);
    // what the API refused on the last save, beside what it was about; it goes as soon as something is changed
    const fields = toApiError(save.error).fieldErrors;
    const shown = withServerProblems(problems, draft, fields);
    const agreed = boq.status === "agreed";
    const chosen = agreedClient(list);
    const notChosen = isNotChosen(boq, list);
    const decides = access.canDecide(boq);
    const blocked = emptyBlock(boq);
    // an internal draft is private to its author until they submit it; others may change it once it is
    const internal = boq.kind === "internal";
    const submittedAt = internal ? boq.submittedAt : null;
    const changes = boq.changes ?? [];
    const changed = changes.length > 0;
    const removed = removedLines(boq.changes);
    const authorWatches = access.canWithdrawSubmission(boq);
    const draftBadge = submittedAt == null ? "Private" : changed ? "Changed" : "Submitted";
    const changedMeanwhile = toApiError(save.error).code === "boq_changed";
    const edited = () => { if (save.error) save.reset(); };
    /** Starts over from a save: the draft, the figures and the save the next one checks against. */
    const startFrom = (saved: Boq) => { setDraft(draftFor(saved)); setStartedFrom(saved.updatedAt); };
    const change = (patch: Partial<Draft>) => { edited(); setDraft((d) => ({ ...d, ...patch })); };
    // a line typed into the last blank row brings ten more
    const changeLine = (key: string, patch: Partial<LineDraft>) => {
        edited();
        setDraft((d) => ({ ...d, lines: withBlankLines(d.lines.map((l) => (l.key === key ? { ...l, ...patch } : l))) }));
    };
    const grow = () => setDraft((d) => ({ ...d, lines: withBlankLines(d.lines, true) }));

    function close() {
        if (dirty && !window.confirm("Discard the changes made since the last save?")) return;
        onClose();
    }
    function submit() {
        if (save.isPending || !editable) return;
        errors.tried();
        if (hasProblems(problems)) return;
        save.mutate(requestOf(draft, boq.kind, startedFrom), {
            onSuccess: (saved) => {
                startFrom(saved);
                toast({ text: `${saved.number ?? saved.title} saved`, sub: money.exact(boqTotal(saved), "USD", { cents: true }), icon: "checkCircle" });
            },
        });
    }
    function move(index: number, by: -1 | 1) {
        edited();
        setDraft((d) => {
            const lines = d.lines.slice();
            [lines[index], lines[index + by]] = [lines[index + by], lines[index]];
            return { ...d, lines };
        });
    }
    function copy() {
        duplicate.mutate(boq.id, {
            onSuccess: (made) => {
                toast({ text: `${made.number ?? made.title} made`, sub: `A copy of ${name}, as a draft`, icon: "checkCircle" });
                links.open(made.id);
            },
            onError: (e) => toast({ text: "It wasn't duplicated", sub: boqErrorMessage(e), icon: "alert" }),
        });
    }
    function reloadLatest() {
        void reload.refetch().then(({ data }) => {
            if (!data) return;
            save.reset();
            startFrom(data);
        });
    }
    /** Takes the draft back from the site, or keeps what others changed: the editor starts over from the answer. */
    function handOver(action: "withdraw" | "keep") {
        const run = action === "withdraw" ? withdrawDraft : keepChanges;
        run.mutate(boq.id, {
            onSuccess: (saved) => {
                startFrom(saved);
                toast(action === "withdraw"
                    ? { text: `${name} withdrawn`, sub: "Only you see it now", icon: "checkCircle" }
                    : { text: "Changes kept", sub: `${name} stays submitted with them`, icon: "checkCircle" });
            },
            onError: (e) => toast({ text: action === "withdraw" ? "It wasn't withdrawn" : "The changes weren't kept", sub: boqErrorMessage(e), icon: "alert" }),
        });
    }
    function pdf() {
        downloadBoqPdf(boq).catch((e) => toast({ text: "The PDF wasn't downloaded", sub: boqErrorMessage(e), icon: "alert" }));
    }
    function print() {
        printBoqPdf(boq).catch((e) => toast({ text: "The PDF wasn't printed", sub: boqErrorMessage(e), icon: "alert" }));
    }

    const setAdjustment = (adjustment: BoqAdjustmentType) => change({ adjustment, adjustmentValue: "" });
    const work = draft.lines.filter((l) => l.nature === "work");
    const permits = draft.lines.filter((l) => l.nature === "permit");
    const workUsed = work.filter(lineUsed).length;
    const full = draft.lines.filter(lineUsed).length >= BOQ_MAX_LINES;
    const tableProps = {
        readOnly: !editable, changes: changesByLine(boq.changes), problems: shown, errors, onChange: changeLine, onMove: move,
        onRemove: (i: number) => change({ lines: withBlankLines(draft.lines.filter((_, at) => at !== i)) }),
    };

    return (
        <Modal size="xl" title={name} sub={`${KIND_LABEL[boq.kind]}${boq.number ? ` · ${boq.title}` : ""} · ${project.title}`} onClose={close}
            headTools={
                <span className="row" style={{ gap: 8 }}>
                    <span className={cx("badge", agreed && "badge-active")}>{agreed ? "Agreed" : internal ? draftBadge : notChosen ? "Not chosen" : "Draft"}</span>
                    {(access.canDuplicate(boq) || editable || access.canDownload(boq)) && (
                        <MenuButton icon="dots" label="More actions" align="right" width={210}>
                            {(done) => (
                                <div>
                                    {access.canDuplicate(boq) && <button className="pop-item" disabled={dirty || duplicate.isPending} title={dirty ? SAVE_FIRST : undefined} onClick={() => { done(); copy(); }}><Icon name="file" />Duplicate</button>}
                                    {editable && <button className="pop-item" disabled={dirty} title={dirty ? SAVE_FIRST : undefined} onClick={() => { done(); setDialog("copy"); }}><Icon name="list" />Copy lines from…</button>}
                                    {access.canDownload(boq) && <button className="pop-item" disabled={dirty} title={dirty ? SAVE_FIRST : undefined} onClick={() => { done(); pdf(); }}><Icon name="download" />Download PDF</button>}
                                    {access.canDownload(boq) && <button className="pop-item" disabled={dirty} title={dirty ? SAVE_FIRST : undefined} onClick={() => { done(); print(); }}><Icon name="print" />Print</button>}
                                    {access.canDelete(boq) && <button className="pop-item" onClick={() => { done(); setDialog("delete"); }}><Icon name="trash" />Delete draft</button>}
                                </div>
                            )}
                        </MenuButton>
                    )}
                </span>
            }
            foot={
                <>
                    <div className="grow muted" style={{ fontSize: 12 }}>
                        {save.error ? <span className="err"><Icon name="alert" />{boqErrorMessage(save.error)}</span> : dirty ? "Unsaved changes" : null}
                        {changedMeanwhile && <button className="btn btn-sm" style={{ marginLeft: 8 }} disabled={reload.isFetching} onClick={reloadLatest}><Icon name="refresh" />Reload</button>}
                    </div>
                    <button className="btn" onClick={close}>{editable ? "Cancel" : "Close"}</button>
                    {decides && (
                        <button className="btn" disabled={dirty || !!blocked} title={dirty ? SAVE_FIRST : blocked ?? undefined} onClick={() => setDialog("send")}><Icon name="send" />Send…</button>
                    )}
                    {decides && !agreed && (
                        <button className="btn" disabled={dirty || !!agreeBlock(boq, list)} title={dirty ? SAVE_FIRST : agreeBlock(boq, list) ?? undefined} onClick={() => setDialog("agree")}><Icon name="checkCircle" />Agree</button>
                    )}
                    {decides && agreed && (
                        <button className="btn" disabled={!!withdrawBlock(boq, list)} title={withdrawBlock(boq, list) ?? undefined} onClick={() => setDialog("withdraw")}><Icon name="x" />Withdraw agreement</button>
                    )}
                    {access.canSubmit(boq) && (
                        <button className="btn" disabled={dirty || boq.lineCount === 0} title={dirty ? SAVE_FIRST : boq.lineCount === 0 ? "Add lines and save first." : undefined} onClick={() => setDialog("submit")}><Icon name="send" />Submit</button>
                    )}
                    {authorWatches && changed && (
                        <button className="btn" disabled={dirty || keepChanges.isPending} title={dirty ? SAVE_FIRST : undefined} onClick={() => handOver("keep")}><Icon name="checkCircle" />Keep the changes</button>
                    )}
                    {authorWatches && (
                        <button className="btn" disabled={dirty || withdrawDraft.isPending} title={dirty ? SAVE_FIRST : undefined} onClick={() => handOver("withdraw")}><Icon name="x" />Withdraw</button>
                    )}
                    {editable && <button className="btn btn-primary" disabled={save.isPending} onClick={submit}>{save.isPending ? "Saving…" : "Save"}</button>}
                </>
            }>
            {agreed && (
                <div className="banner done" style={{ marginBottom: 14 }}>
                    <Icon name="lock" />
                    <div className="grow">
                        <b>Agreed{boq.agreedAt ? ` on ${fmtDateY(boq.agreedAt)}` : ""}{boq.agreedBy ? ` by ${boq.agreedBy.name}` : ""}.</b> It is locked and its total is part of the site's work price.
                        {decides ? " Withdraw the agreement to change it." : ""}
                    </div>
                </div>
            )}
            {notChosen && (
                <div className="banner" style={{ marginBottom: 14 }}>
                    <Icon name="info" />
                    <div className="grow"><b>Not chosen.</b> {chosen?.number ?? "Another client BOQ"} is the agreed one. This stays a draft, to change, send or keep.</div>
                </div>
            )}
            {authorWatches && (
                <div className={cx("banner", changed && "hold")} style={{ marginBottom: 14 }}>
                    <Icon name={changed ? "alert" : "info"} />
                    <div className="grow">
                        {changed
                            ? <><b>Changed since you submitted it.</b> The site&apos;s pricing managers or owner changed this draft: the changes are marked below. Keep them, or withdraw the draft to make it private again.</>
                            : <><b>Submitted on {fmtDateY(submittedAt!)}:</b> the site&apos;s pricing managers and owner see it and may change it.{!editable && " Withdraw it to change it yourself."}</>}
                    </div>
                </div>
            )}
            {submittedAt != null && !authorWatches && access.reviews && (
                <div className="banner" style={{ marginBottom: 14 }}>
                    <Icon name="info" />
                    <div className="grow">
                        <b>Submitted by {boq.author.name}</b> on {fmtDateY(submittedAt)}. They are told when it is changed.
                        {changed && " It has been changed since: the changes are marked below."}
                    </div>
                </div>
            )}
            {!agreed && !editable && !authorWatches && (
                <div className="banner" style={{ marginBottom: 14 }}>
                    <Icon name="info" />
                    <div className="grow">{access.open ? "You can read this BOQ but not change it." : "The site is closed: a BOQ can't be changed until it is reopened."}</div>
                </div>
            )}

            <div className="field">
                <label className="label required" htmlFor="boq-title">Title</label>
                <input id="boq-title" className="input" value={draft.title} disabled={!editable} onChange={(e) => change({ title: e.target.value })} onBlur={errors.touch("title")} />
                <div className="hint">{!internal ? "The client sees it on the PDF." : submittedAt ? "You, the site's pricing managers and its owner see it." : "Only you see it until you submit it."} At most {BOQ_TITLE_MAX} characters.</div>
                <FieldError message={errors.show("title", problems.title) ?? fields.title} />
            </div>
            {boq.kind === "vo" && (
                <div className="field mt">
                    <label className="label required" htmlFor="boq-reason">Reason</label>
                    <AutoGrowTextarea id="boq-reason" className="input" minRows={2} maxRows={6} value={draft.reason} disabled={!editable}
                        onChange={(e) => change({ reason: e.target.value })} onBlur={errors.touch("reason")} />
                    <div className="hint">Why the variation is needed. The client sees it on the PDF. At most {BOQ_REASON_MAX} characters.</div>
                    <FieldError message={errors.show("reason", problems.reason) ?? fields.reason} />
                </div>
            )}

            <div className="spread mt" style={{ marginBottom: 6 }}>
                <span className="u">Lines · {workUsed}</span>
                {editable && <span className="muted" style={{ fontSize: 12 }}>Enter moves to the next cell · the arrows move between cells · empty rows are left out when it is saved</span>}
            </div>
            {editable || workUsed > 0
                ? <BoqLinesTable label="Lines" nature="work" lines={work} first={0} onGrow={grow} {...tableProps} />
                : <p className="muted" style={{ margin: "0 0 8px" }}>No lines yet.</p>}

            <div className="spread mt" style={{ marginBottom: 6 }}>
                <span className="u">Permits · {permits.length}</span>
                {editable && (
                    <button type="button" className="btn btn-sm" disabled={full} onClick={() => change({ lines: withNewLine(draft.lines, "permit") })}>
                        <Icon name="plus" />Add a permit
                    </button>
                )}
            </div>
            {permits.length === 0
                ? <p className="muted" style={{ margin: "0 0 8px" }}>No permits. They are charged as they are: no supervision and no TVA on them.</p>
                : (
                    <>
                        <BoqLinesTable label="Permits" nature="permit" lines={permits} first={work.length} {...tableProps} />
                        <div className="hint mt-s">Charged as they are: no supervision, no TVA and no adjustment on them. Their real cost goes in the expenses.</div>
                    </>
                )}
            {removed.length > 0 && (
                <div className="hint mt-s"><b>Removed since you submitted it:</b> {removed.map((c) => c.description).join(", ")}</div>
            )}
            <FieldError message={shown.lines} />
            {boq.kind !== "vo" && editable && <div className="hint mt-s">A negative unit cost is only allowed on a VO.</div>}

            <div className="field mt">
                <label className="label">Adjust the whole BOQ</label>
                <div className="row wrap" style={{ gap: 10, alignItems: "center" }}>
                    <Segmented value={draft.adjustment} onChange={setAdjustment} disabled={!editable} aria-label="Adjust the whole BOQ" options={[
                        { value: "none", label: "None" }, { value: "percent", label: "By %" }, { value: "total", label: "To a new total" },
                    ]} />
                    {draft.adjustment === "total" && (
                        <GroupedNumberInput className="input mono" style={{ width: 130 }} disabled={!editable} aria-label="New total"
                            placeholder="e.g. 90,000" value={draft.adjustmentValue} shape={AMOUNT} signed
                            onBlur={errors.touch("adjustment")} onChange={(next) => change({ adjustmentValue: next })} />
                    )}
                    {draft.adjustment === "percent" && (
                        <input className="input mono" style={{ width: 130 }} inputMode="decimal" disabled={!editable}
                            aria-label={draft.adjustment === "percent" ? "Adjustment percent" : "New total"}
                            placeholder={draft.adjustment === "percent" ? "e.g. -5" : "e.g. 90000"} value={draft.adjustmentValue}
                            onBlur={errors.touch("adjustment")}
                            onChange={(e) => {
                                const next = fitSigned(e.target.value, BOQ_PERCENT, draft.adjustmentValue, true);
                                if (next != null) change({ adjustmentValue: next });
                            }} />
                    )}
                    {draft.adjustment === "percent" && <span className="muted">% of the work subtotal; a minus takes it off</span>}
                </div>
                <FieldError message={errors.show("adjustment", problems.adjustmentValue) ?? fields.adjustmentValue} />
            </div>

            <BoqTotals boq={boq} draft={draft} />
            <BoqDeliveries boq={boq} />
            {/* writing a client BOQ, the engineers' drafts and the site's other BOQs can be opened under it */}
            {boq.kind === "client" && editable && <BoqReferences project={project} boq={boq} list={list} />}

            {dialog === "agree" && <AgreeBoqModal project={project} boq={boq} onClose={() => setDialog(null)} />}
            {dialog === "withdraw" && <WithdrawBoqModal project={project} boq={boq} onClose={() => setDialog(null)} />}
            {dialog === "send" && <SendBoqModal project={project} boq={boq} onClose={() => { setDialog(null); links.closeSend(); }} />}
            {dialog === "copy" && (
                <CopyLinesModal project={project} boq={boq} list={list}
                    onCopied={(saved) => { startFrom(saved); setDialog(null); }} onClose={() => setDialog(null)} />
            )}
            {dialog === "submit" && (
                <SubmitBoqModal name={name} owner={project.owner?.name} pending={submitDraft.isPending} error={submitDraft.error}
                    onSubmit={() => submitDraft.mutate(boq.id, {
                        onSuccess: (saved) => {
                            startFrom(saved);
                            setDialog(null);
                            toast({ text: `${name} submitted`, sub: `To ${project.title}. You can withdraw it any time`, icon: "checkCircle" });
                        },
                    })}
                    onClose={() => { submitDraft.reset(); setDialog(null); }} />
            )}
            {dialog === "delete" && (
                <DeleteBoqModal name={name} pending={remove.isPending} error={remove.error}
                    onDelete={() => remove.mutate(boq.id, {
                        onSuccess: () => { toast({ text: `${name} deleted`, sub: project.title, icon: "trash" }); onClose(); },
                    })}
                    onClose={() => setDialog(null)} />
            )}
        </Modal>
    );
}

function SubmitBoqModal({ name, owner, pending, error, onSubmit, onClose }: {
    name: string; owner?: string; pending: boolean; error: unknown; onSubmit: () => void; onClose: () => void;
}) {
    return (
        <Modal size="sm" title={`Submit ${name}?`} onClose={pending ? undefined : onClose}
            foot={
                <>
                    <div className="grow muted" style={{ fontSize: 12 }}>{error != null && <span className="err"><Icon name="alert" />{boqErrorMessage(error)}</span>}</div>
                    <button className="btn" disabled={pending} onClick={onClose}>Cancel</button>
                    <button className="btn btn-primary" disabled={pending} onClick={onSubmit}>{pending ? "Submitting…" : "Submit"}</button>
                </>
            }>
            <p style={{ margin: 0 }}>
                The site&apos;s pricing managers{owner ? ` and its owner, ${owner},` : " and its owner"} will see this draft and may change it. You are told when they do.
            </p>
            <p style={{ margin: "8px 0 0" }}>While it is submitted you can read it but not change it. You can withdraw it at any time to make it private again.</p>
        </Modal>
    );
}

function DeleteBoqModal({ name, pending, error, onDelete, onClose }: { name: string; pending: boolean; error: unknown; onDelete: () => void; onClose: () => void }) {
    return (
        <Modal size="sm" title={`Delete ${name}?`} onClose={pending ? undefined : onClose}
            foot={
                <>
                    <div className="grow muted" style={{ fontSize: 12 }}>{error != null && <span className="err"><Icon name="alert" />{boqErrorMessage(error)}</span>}</div>
                    <button className="btn" disabled={pending} onClick={onClose}>Cancel</button>
                    <button className="btn btn-danger" disabled={pending} onClick={onDelete}>{pending ? "Deleting…" : "Delete"}</button>
                </>
            }>
            <p style={{ margin: 0 }}>This draft and its lines are deleted. It can't be brought back.</p>
        </Modal>
    );
}
