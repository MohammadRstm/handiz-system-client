import { Fragment } from "react";
import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import { toast } from "@/shared/components/Feedback/toast";
import Modal from "@/shared/components/Overlays/Modal";
import { fmtDayDateY, fmtTime } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import { cx } from "@/shared/utils/cx";
import { followUpClosed, followUpChipLabel, followUpState, followUpText, type CalendarFollowUp } from "./calendarFollowUps";
import { followUpKind, followUpWhen } from "./followUpWords";
import { useCancelScheduledChange, useCloseCommitment } from "./protonApi";

/** One of Proton's follow-ups on a day of the Calendar: its time, its kind and its words; marked when late, greyed once over. */
export function CalendarFollowUpChip({ item, onOpen }: { item: CalendarFollowUp; onOpen: () => void }) {
    const closed = followUpClosed(item);
    const late = item.type === "commitment" && item.commitment.overdue;
    const label = followUpChipLabel(item);
    const text = followUpText(item);
    return (
        <button type="button" className={cx("mcal-mtg", "mcal-fu", late && "late", closed && "closed")}
            title={`${fmtTime(item.at)} · ${label}: ${text}${closed || late ? ` (${followUpState(item)})` : ""}`} onClick={onOpen}>
            <span className="t">{fmtTime(item.at)}</span>
            <span className="tp">{label}</span>
            <span className="w" dir="auto">{text}</span>
            {(closed || late) && <span className="sr-only">, {followUpState(item)}</span>}
        </button>
    );
}

/**
 * One follow-up opened from the Calendar: what it is, when, what it is about and where it stands. An open one can be
 * marked done or dropped, and a waiting change cancelled, as from Proton's own list; adding and moving stay with Proton.
 */
export function CalendarFollowUpDetails({ item, onClose }: { item: CalendarFollowUp; onClose: () => void }) {
    const close = useCloseCommitment();
    const cancel = useCancelScheduledChange();
    const busy = close.isPending || cancel.isPending;
    const error = close.error ?? cancel.error;
    const text = followUpText(item);

    const closeCommitment = (id: number, done: boolean) =>
        close.mutate({ id, done }, {
            onSuccess: () => {
                toast({ text: done ? "Marked done" : "Dropped", sub: text, icon: done ? "checkCircle" : "trash" });
                onClose();
            },
        });
    const cancelChange = (id: string) =>
        cancel.mutate(id, {
            onSuccess: () => {
                toast({ text: "Change cancelled", sub: text, icon: "checkCircle" });
                onClose();
            },
        });

    const open = !followUpClosed(item);
    const actions = item.type === "commitment"
        ? open && (
            <>
                <button className="btn" disabled={busy} onClick={() => closeCommitment(item.commitment.id, false)}>Drop</button>
                <button className="btn" disabled={busy} onClick={() => closeCommitment(item.commitment.id, true)}><Icon name="check" />Mark done</button>
            </>
        )
        : item.change.status === "scheduled" && (
            <button className="btn" disabled={busy} onClick={() => cancelChange(item.change.id)}>Cancel the change</button>
        );

    return (
        <Modal title={item.type === "commitment" ? followUpKind(item.commitment.kind) : item.change.title}
            sub={`${fmtDayDateY(item.at)} · ${fmtTime(item.at)}`} onClose={onClose}
            foot={
                <>
                    <span className="grow" />
                    {actions}
                    <button className="btn btn-primary" onClick={onClose}>Close</button>
                </>
            }>
            <dl className="mcal-facts">
                {item.type === "commitment" ? <CommitmentFacts item={item} /> : <ChangeFacts item={item} />}
                <dt>Status</dt>
                <dd>{followUpState(item)}</dd>
                {item.type === "change" && item.change.status === "failed" && item.change.message && (
                    <>
                        <dt>Why</dt>
                        <dd dir="auto">{item.change.message}</dd>
                    </>
                )}
            </dl>
            <p className="muted">
                {item.type === "commitment"
                    ? "Proton keeps track of this for you. To change it or its time, ask Proton."
                    : "You confirmed this change for later. Proton makes it at its time, as you, and tells you how it went."}
            </p>
            {error && <p className="err" role="alert"><ErrorMessage error={error} /></p>}
        </Modal>
    );
}

/** What the person said, when, and the project, client or person it is about. */
function CommitmentFacts({ item }: { item: Extract<CalendarFollowUp, { type: "commitment" }> }) {
    const c = item.commitment;
    const about = [c.project?.name, c.client?.name, c.person?.name].filter(Boolean).join(" · ");
    return (
        <>
            <dt>What</dt>
            <dd className="desc" dir="auto">{c.text}</dd>
            <dt>When</dt>
            <dd>{followUpWhen(item.at)}</dd>
            {about && (
                <>
                    <dt>About</dt>
                    <dd>{about}</dd>
                </>
            )}
        </>
    );
}

/** When the change runs, and what it changes, as its card showed it. */
function ChangeFacts({ item }: { item: Extract<CalendarFollowUp, { type: "change" }> }) {
    return (
        <>
            <dt>When</dt>
            <dd>{followUpWhen(item.at)}</dd>
            {item.change.changes.map((line) => (
                <Fragment key={line.label}>
                    <dt>{line.label}</dt>
                    <dd>{line.before != null && <><s className="muted">{line.before}</s>{" → "}</>}{line.after}</dd>
                </Fragment>
            ))}
        </>
    );
}
