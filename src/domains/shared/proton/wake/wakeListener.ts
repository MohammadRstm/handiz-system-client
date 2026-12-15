import type { Model } from "vosk-browser";

/*
 * "Hey Proton": the microphone is heard on this device by a small speech model (Vosk, run in a worker), held to a few
 * phrases, so nothing leaves the browser until Proton is actually called. The library and the model load only when
 * the person turns listening on. The model is served by the app itself (public/vosk, fetched at build time), as the
 * content security policy allows nothing else.
 */

/** The phrases it listens for; anything else is heard as "[unk]" and ignored. */
export const WAKE_PHRASES = [
    "hey proton", "hi proton", "hello proton", "okay proton", "ok proton", "yo proton", "proton",
] as const;

const MODEL_URL = "/vosk/vosk-model-small-en-us-0.15.tar.gz";

/** Whether what the model heard calls Proton. */
export const callsProton = (text: string) => /\bproton\b/i.test(text);

let model: Promise<Model> | null = null;

/** The speech model, loaded once per page and kept for the next time listening starts. */
function loadModel(): Promise<Model> {
    model ??= import("vosk-browser")
        // the worker fetches the model from its own blob address, so it is given the whole address
        // log level -1: only its errors reach the console, not every file it unpacks
        .then((vosk) => vosk.createModel(new URL(MODEL_URL, window.location.origin).href, -1))
        .catch((error: unknown) => {
            model = null;
            throw error;
        });
    return model;
}

export type WakeListener = {
    /** The browser started the sound paused (no click on the page yet): a click resumes it. */
    readonly waitingForClick: boolean;
    resume(): Promise<void>;
    stop(): void;
};

/**
 * Starts hearing the microphone for the wake phrases; `onWake` is called each time one is heard. Rejects when the
 * microphone is refused or the model can't be loaded.
 */
export async function startWakeListener(onWake: () => void): Promise<WakeListener> {
    const speech = await loadModel();
    const microphone = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
    });
    const sound = new AudioContext();
    const recognizer = new speech.KaldiRecognizer(sound.sampleRate, JSON.stringify([...WAKE_PHRASES, "[unk]"]));
    recognizer.on("result", (message) => {
        if ("result" in message && "text" in message.result && callsProton(message.result.text)) onWake();
    });

    const source = sound.createMediaStreamSource(microphone);
    // ScriptProcessor hands each block of sound to the recognizer; an AudioWorklet would need a module of its own
    const feed = sound.createScriptProcessor(4096, 1, 1);
    feed.onaudioprocess = (event) => {
        try {
            recognizer.acceptWaveform(event.inputBuffer);
        } catch {
            // a block lost while stopping: nothing to do
        }
    };
    source.connect(feed);
    feed.connect(sound.destination);
    await sound.resume().catch(() => undefined);

    let stopped = false;
    return {
        get waitingForClick() {
            return !stopped && sound.state === "suspended";
        },
        resume: () => sound.resume(),
        stop() {
            if (stopped) return;
            stopped = true;
            feed.onaudioprocess = null;
            source.disconnect();
            feed.disconnect();
            microphone.getTracks().forEach((track) => track.stop());
            void sound.close();
            recognizer.remove();
        },
    };
}
