import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useProton } from "../protonStore";
import { endVoice, tellVoice, useVoice, voiceActive } from "../protonVoice";
import { startWakeListener, type WakeListener } from "./wakeListener";

/** The person's choice, kept on this device: they turned "Hey Proton" on. */
const CHOSEN = "hourline-hey-proton";

/** After a call, the phrase isn't listened for again this long (and never while the voice is running). */
const COOLDOWN_MS = 8_000;
/** A call nobody follows up within this long is hung up, so a wrong wake costs only seconds of voice. */
const NO_ANSWER_MS = 15_000;

export type HeyProtonStatus = "off" | "loading" | "listening" | "paused" | "needs-click" | "blocked" | "failed";
/** How the listener itself is doing; "off" and "paused" come from the person's choice and the voice instead. */
type ListenerState = Exclude<HeyProtonStatus, "off" | "paused">;

function chosen(): boolean {
    try {
        return localStorage.getItem(CHOSEN) === "on";
    } catch {
        return false;
    }
}

function remember(on: boolean) {
    try {
        if (on) localStorage.setItem(CHOSEN, "on");
        else localStorage.removeItem(CHOSEN);
    } catch {
        // only a convenience
    }
}

/**
 * Listens for "Hey Proton" while the person has it on and the page is open. A call starts Proton's voice through
 * `onCall`, has Proton greet them, and hangs up if they then say nothing. Listening pauses while the voice runs, so
 * Proton never hears itself, and while a voice note is recorded, so its words never start a call.
 */
export function useHeyProton(onCall: () => void, greeting: string) {
    const [on, setOn] = useState(chosen);
    const [listening, setListening] = useState<ListenerState>("loading");
    const voice = useVoice();
    const talking = voiceActive(voice.status);
    const { recording } = useProton();
    const busy = talking || recording;
    const status: HeyProtonStatus = !on ? "off" : busy ? "paused" : listening;
    const listener = useRef<WakeListener | null>(null);
    const quietUntil = useRef(0);
    const called = useRef<{ at: number; greeted: boolean; answered: boolean } | null>(null);

    const call = useEffectEvent(() => {
        if (Date.now() < quietUntil.current || busy) return;
        quietUntil.current = Date.now() + COOLDOWN_MS;
        called.current = { at: Date.now(), greeted: false, answered: false };
        onCall();
    });

    // the listener runs while it is on and nothing else uses the microphone
    useEffect(() => {
        if (!on || busy) return;
        let cancelled = false;
        startWakeListener(() => call()).then(
            (started) => {
                if (cancelled) {
                    started.stop();
                    return;
                }
                listener.current = started;
                setListening(started.waitingForClick ? "needs-click" : "listening");
            },
            (error: unknown) => {
                if (cancelled) return;
                const refused = error instanceof DOMException && (error.name === "NotAllowedError" || error.name === "SecurityError");
                setListening(refused ? "blocked" : "failed");
            },
        );
        return () => {
            cancelled = true;
            listener.current?.stop();
            listener.current = null;
        };
    }, [on, busy]);

    // the browser holds sound back until the page is clicked: the first click starts it
    useEffect(() => {
        if (status !== "needs-click") return;
        const resume = () => void listener.current?.resume().then(() => setListening("listening"));
        window.addEventListener("pointerdown", resume, { once: true });
        return () => window.removeEventListener("pointerdown", resume);
    }, [status]);

    // once the voice is connected Proton says hello; anything the person says counts as an answer
    useEffect(() => {
        const current = called.current;
        if (!current) return;
        if (voice.status === "listening" && !current.greeted) {
            current.greeted = true;
            tellVoice(greeting);
        }
        if (voice.heard.trim()) current.answered = true;
        if (!voiceActive(voice.status) && current.greeted) called.current = null;
    }, [voice.status, voice.heard, greeting]);

    // a call nobody answers is hung up
    useEffect(() => {
        if (!talking || !called.current) return;
        const current = called.current;
        const id = setTimeout(() => {
            if (called.current === current && !current.answered) void endVoice();
        }, Math.max(0, current.at + NO_ANSWER_MS - Date.now()));
        return () => clearTimeout(id);
    }, [talking]);

    const turn = (next: boolean) => {
        remember(next);
        // a fresh start says it is getting ready, not what the last one ended on
        setListening("loading");
        setOn(next);
    };

    return { on, status, turn };
}
