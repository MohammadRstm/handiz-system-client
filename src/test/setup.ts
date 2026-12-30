import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, vi } from "vitest";
import { server } from "./server";
import { clearToasts, TOAST_MS } from "@/shared/components/Feedback/toast";
import { setBrand } from "@/shared/brand";
import { TYPING } from "@/domains/shared/proton/useTyping";

// Toasts stay put through a test, however slowly it runs, and a dismissed one goes at once (toast.test.ts checks the
// real timings).
TOAST_MS.short = TOAST_MS.long = 60_000;
TOAST_MS.exit = 0;

// Proton's answers show as soon as they are in, not a word at a time (useTyping.test.ts and proton.test.tsx turn it on).
TYPING.on = false;

// Pages load on demand, so the first test to open one waits for its code as well as its data.
configure({ asyncUtilTimeout: 5000 });

// The live connection talks to a stand-in hub: tests send its signals with live.emit.
vi.mock("@microsoft/signalr", () => import("./liveHub"));
// the demo hides Execution and the BOA (app/permissions/shownDomains.ts); the tests keep them, so their code stays tested
vi.mock("@/app/permissions/shownDomains", () => ({ SHOWN_DOMAINS: ["design", "execution"], HIDDEN_PERMISSIONS: [], shownPermissions: (list: unknown[]) => list }));

// jsdom doesn't scroll, or watch sizes.
window.scrollTo = () => {};
Element.prototype.scrollTo = () => {};
Element.prototype.scrollBy = () => {};
window.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
};

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
    cleanup();
    server.resetHandlers();
    // toasts live outside React, so one test's would show in the next
    clearToasts();
    // the company's look lives outside React too (and is remembered in localStorage)
    setBrand({ name: null, theme: "default", orbStyle: "colour" });
});
afterAll(() => server.close());
