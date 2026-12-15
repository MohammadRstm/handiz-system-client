import { describe, expect, it } from "vitest";
import { callsProton, WAKE_PHRASES } from "./wakeListener";

describe("Hey Proton's phrases", () => {
    it("is called by every phrase it listens for, and by its name alone", () => {
        for (const phrase of WAKE_PHRASES) expect(callsProton(phrase)).toBe(true);
        expect(callsProton("[unk] hey proton")).toBe(true);
    });

    it("isn't called by what isn't its name", () => {
        expect(callsProton("")).toBe(false);
        expect(callsProton("[unk]")).toBe(false);
        expect(callsProton("protons")).toBe(false);
    });
});
