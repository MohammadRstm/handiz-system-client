import type { Model } from "vosk-browser";

/*
 * "Hey Proton": the microphone is heard on this device by a small speech model (Vosk, run in a worker), held to a few
 * phrases, so nothing leaves the browser until Proton is actually called. The library and the model load only when
 * the person turns listening on. The model and the library's worker are served by the app itself (public/vosk: the
 * model fetched at build time, the worker written by scripts/vosk-worker.mjs), the worker with a policy of its own.
 */

/** The phrases it listens for; anything else is heard as "[unk]" and ignored. */
export const WAKE_PHRASES = [
    "hey proton", "hi proton", "hello proton", "okay proton", "ok proton", "yo proton", "proton",
] as const;

const MODEL_URL = "/vosk/vosk-model-small-en-us-0.15.tar.gz";
const WORKER_URL = "/vosk/vosk-worker.js";
/** Longer than this without the model ready, and listening gives up rather than wait for ever (a slow line included). */
const READY_WITHIN_MS = 20 * 60_000;

/** Whether what the model heard calls Proton. */
export const callsProton = (text: string) => /\bproton\b/i.test(text);

let model: Promise<Model> | null = null;

/**
 * Starts the library's model on the worker file the app serves, rather than the copy the library would start from a
 * blob: address (which the app's policy stops). The library makes its worker at once, inside createModel, so the
 * browser's Worker is swapped for that one call only. A worker that fails to start, or a model that never gets ready,
 * rejects instead of waiting for ever.
 */
function startModel(vosk: typeof import("vosk-browser")): Promise<Model> {
    const Native = window.Worker;
    let fail: (error: Error) => void = () => {};
    const failed = new Promise<never>((_, reject) => { fail = reject; });
    window.Worker = class extends Native {
        constructor(_url: string | URL, options?: WorkerOptions) {
            super(WORKER_URL, options);
            this.addEventListener("error", (event) => fail(new Error(event.message || "The speech worker didn't start.")));
        }
    };
    let loading: Promise<Model>;
    try {
        // the worker fetches the model itself, so it is given the whole address; log level -1: errors only
        loading = vosk.createModel(new URL(MODEL_URL, window.location.origin).href, -1);
    } finally {
        window.Worker = Native;
    }
    const tooLong = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("The speech model took too long to load.")), READY_WITHIN_MS));
    return Promise.race([loading, failed, tooLong]);
}

/** The speech model, loaded once per page and kept for the next time listening starts. */
function loadModel(): Promise<Model> {
    model ??= import("vosk-browser")
        .then(startModel)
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
