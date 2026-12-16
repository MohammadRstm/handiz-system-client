import { useState } from "react";
import { errorMessage } from "@/api/errors";
import AutoGrowTextarea from "@/shared/components/Forms/AutoGrowTextarea";
import { FieldError } from "@/shared/components/Forms/Field";
import { PersonName } from "@/shared/components/Identity/People";
import { fmtDayDate } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import { MEETING_NOTES_MAX, useSaveMeetingNotes, type Meeting } from "./meetingsApi";

/**
 * A meeting's notes, what it agreed: read by everyone who sees the meeting, written in place by whoever set it, the
 * people in it, or meeting:manage.
 */
export default function MeetingNotes({ meeting }: { meeting: Meeting }) {
    const save = useSaveMeetingNotes();
    const [editing, setEditing] = useState(false);
    const [text, setText] = useState(meeting.notes ?? "");
    const tooLong = text.trim().length > MEETING_NOTES_MAX;

    if (editing) {
        return (
            <div className="mtg-notes editing">
                <AutoGrowTextarea className="input" minRows={3} maxRows={14} maxLength={MEETING_NOTES_MAX} value={text} autoFocus
                    aria-label="Meeting notes" placeholder="What was agreed, decided or left to do" onChange={(e) => setText(e.target.value)} />
                <FieldError message={tooLong ? `At most ${MEETING_NOTES_MAX} characters.` : save.error != null ? errorMessage(save.error) : undefined} />
                <div className="row mt-s" style={{ gap: 6, justifyContent: "flex-end" }}>
                    <button className="btn btn-sm" onClick={() => { save.reset(); setEditing(false); }}>Cancel</button>
                    <button className="btn btn-sm btn-primary" disabled={tooLong || save.isPending}
                        onClick={() => save.mutate({ id: meeting.id, notes: text.trim() || null }, { onSuccess: () => setEditing(false) })}>
                        {save.isPending ? "Saving…" : "Save notes"}
                    </button>
                </div>
            </div>
        );
    }

    if (!meeting.notes && !meeting.canWriteNotes) return null;
    return (
        <div className="mtg-notes">
            {meeting.notes && (
                <>
                    <div className="mtg-notes-text">{meeting.notes}</div>
                    {meeting.notesUpdatedBy && (
                        <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>
                            Notes by <PersonName person={meeting.notesUpdatedBy} />{meeting.notesUpdatedAt && <> · {fmtDayDate(meeting.notesUpdatedAt)}</>}
                        </div>
                    )}
                </>
            )}
            {meeting.canWriteNotes && (
                <button className="btn btn-sm btn-quiet" style={{ marginTop: 2 }} onClick={() => { setText(meeting.notes ?? ""); setEditing(true); }}>
                    <Icon name="edit" />{meeting.notes ? "Edit notes" : "Add notes"}
                </button>
            )}
        </div>
    );
}
