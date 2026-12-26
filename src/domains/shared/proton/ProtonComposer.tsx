import { useEffect, useState, type RefObject } from "react";
import { errorMessage } from "@/api/errors";
import AutoGrowTextarea from "@/shared/components/Forms/AutoGrowTextarea";
import Icon from "@/shared/icons/Icon";
import { enterSends } from "@/shared/utils/enterSends";
import RecordingBar from "@/shared/voice/RecordingBar";
import { useVoiceRecorder } from "@/shared/voice/useVoiceRecorder";
import { useProtonUsage } from "./protonApi";
import { recordingNote } from "./protonStore";
import { useVoice, voiceActive } from "./protonVoice";
import type { ProtonConversation } from "./useProtonConversation";

type ProtonComposerProps = {
    conversation: ProtonConversation;
    /** The box the panel puts the keyboard in when it opens. */
    input: RefObject<HTMLTextAreaElement | null>;
    canStartOver: boolean;
    /** Whether the person is writing to Proton: the blob listens. */
    onComposing: (composing: boolean) => void;
};

/**
 * Where the person writes to Proton or records a voice note for it, with this month's allowance (never money) and a
 * fresh start.
 */
export default function ProtonComposer({ conversation, input, canStartOver, onComposing }: ProtonComposerProps) {
    const [text, setText] = useState("");
    const usage = useProtonUsage();
    const left = usage.data;
    const voice = useVoice();
    const canTalk = left?.voiceAvailable === true && !voiceActive(voice.status);
    const note = useVoiceRecorder();
    const [starting, setStarting] = useState(false);
    const [sendingNote, setSendingNote] = useState(false);
    const [noteError, setNoteError] = useState<string | null>(null);
    const problem = noteError ?? note.error;

    const recording = note.state === "recording";
    useEffect(() => {
        if (!recording) return;
        recordingNote(true);
        return () => recordingNote(false);
    }, [recording]);

    const record = async () => {
        setNoteError(null);
        setStarting(true);
        try { await note.start(); } finally { setStarting(false); }
    };

    const sendNote = async () => {
        setNoteError(null);
        setSendingNote(true);
        try {
            const blob = await note.finish();
            if (!blob) return;
            await conversation.voiceNote(blob);
            note.discard();
        } catch (error) {
            // the recording stays, to send again or discard
            setNoteError(errorMessage(error));
        } finally {
            setSendingNote(false);
        }
    };

    const discardNote = () => {
        setNoteError(null);
        note.discard();
    };

    const send = () => {
        const question = text.trim();
        if (!question || conversation.pending) return;
        setText("");
        onComposing(false);
        conversation.question(question);
    };

    return (
        <div className="proton-foot">
            {note.state !== "idle" ? (
                <div className="proton-composer">
                    <RecordingBar seconds={note.seconds} stopped={!recording} doneLabel="Send" busy={sendingNote} onDone={() => void sendNote()} onDiscard={discardNote} />
                </div>
            ) : (
            <form className="proton-composer" onSubmit={(e) => { e.preventDefault(); send(); }}>
                {/* grows with the question up to five lines, then scrolls. Enter sends on a computer (Shift+Enter is a new line)
                    and is a new line on a phone */}
                <AutoGrowTextarea
                    ref={input}
                    className="input"
                    aria-label="Ask Proton"
                    placeholder="Ask me anything"
                    minRows={1}
                    maxRows={5}
                    maxLength={2000}
                    dir="auto"
                    value={text}
                    onChange={(e) => { setText(e.target.value); onComposing(e.target.value.trim().length > 0); }}
                    onBlur={() => onComposing(false)}
                    onKeyDown={(e) => { if (enterSends(e)) { e.preventDefault(); send(); } }}
                />
                {canTalk && !conversation.pending && !text.trim() && (
                    <button className="btn" type="button" disabled={starting || !left.available} onClick={() => void record()} aria-label="Send a voice note" title="Send a voice note">
                        <Icon name="mic" />
                    </button>
                )}
                {canTalk && !conversation.pending && (
                    <button className="btn" type="button" onClick={() => void conversation.talk()} aria-label="Talk to Proton" title="Talk to Proton">
                        <Icon name="voiceWave" />
                    </button>
                )}
                {conversation.pending ? (
                    // stopping keeps nothing of the answer: no text, no proposed change
                    <button className="btn" type="button" onClick={conversation.stop} aria-label="Stop">
                        <Icon name="stop" />
                    </button>
                ) : (
                    <button className="btn btn-primary" type="submit" disabled={!text.trim()} aria-label="Send">
                        <Icon name="send" />
                    </button>
                )}
            </form>
            )}
            {problem && <div className="err" role="alert"><Icon name="alert" />{problem}</div>}
            {sendingNote && <div className="muted proton-writing-out" role="status">Writing out your voice note…</div>}
            <div className="proton-meta muted">
                {left ? (left.companyLimitReached ? "Proton has used this month's budget."
                    : `${left.questionsRemaining} of ${left.questionsAllowed} questions left this month`) : " "}
                {canStartOver && <button className="btn btn-quiet btn-sm" onClick={conversation.startOver}>New conversation</button>}
            </div>
        </div>
    );
}
