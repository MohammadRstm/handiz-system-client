import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FOLLOW_MAX_MS, FOLLOW_MS, LIT_MS, OPEN_MS, ROW_WAIT_MS, WAIT_MS, scrollToSpot, showSpot } from "./spots";

const scrolled = vi.fn();

/** A part of the page, marked as the app marks it, with rows of its list inside. */
function part(spot: string, rows: string[] = []) {
    const element = document.createElement("div");
    element.setAttribute("data-proton-spot", spot);
    for (const row of rows) {
        const child = document.createElement("div");
        child.setAttribute("data-proton-row", row);
        element.appendChild(child);
    }
    document.body.appendChild(element);
    return element;
}

/** Where jsdom says the element is: it lays nothing out, so the test moves it by hand, as content loading above it would. */
function placeAt(element: HTMLElement, top: number) {
    element.getBoundingClientRect = () => ({ top, bottom: top + 100, left: 0, right: 100, width: 100, height: 100, x: 0, y: top, toJSON: () => ({}) });
}

/** A part folded to its head, with the button that opens it; `opens`: whether pressing it opens it. */
function folded(spot: string, opens = true) {
    const element = part(spot);
    const button = document.createElement("button");
    button.setAttribute("data-proton-opener", "");
    button.setAttribute("aria-expanded", "false");
    button.addEventListener("click", () => {
        if (opens) setTimeout(() => button.setAttribute("aria-expanded", "true"), 50);
    });
    element.appendChild(button);
    return { element, button };
}

const ask = (spot: string, row: { kind: string; id: number } | null = null) => ({ spot, row, label: "the list of clients" });

beforeEach(() => {
    vi.useFakeTimers();
    scrolled.mockReset();
    // jsdom draws nothing, so it can't scroll: what was asked of it is what counts
    Element.prototype.scrollIntoView = scrolled;
});

afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
});

describe("Proton scrolling to a part of the page", () => {
    it("scrolls to the part below the top bar, lights it for two seconds and leaves the keyboard alone", async () => {
        const list = part("clients_list");
        const input = document.createElement("input");
        document.body.appendChild(input);
        input.focus();

        const result = showSpot(ask("clients_list"), { moved: false });
        await vi.advanceTimersByTimeAsync(1_000);

        expect(await result).toBe("shown");
        expect(scrolled).toHaveBeenCalledWith({ behavior: "smooth", block: "start" });
        expect(scrolled.mock.contexts[0]).toBe(list);
        expect(list).toHaveClass("proton-spot-lit");
        expect(document.activeElement).toBe(input);

        await vi.advanceTimersByTimeAsync(LIT_MS);
        expect(list).not.toHaveClass("proton-spot-lit");
    });

    it("jumps without the smooth scroll for someone who prefers less motion", async () => {
        vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce"), media: query }));
        part("clients_list");

        const result = showSpot(ask("clients_list"), { moved: false });
        await vi.advanceTimersByTimeAsync(1_000);

        expect(await result).toBe("shown");
        expect(scrolled).toHaveBeenCalledWith({ behavior: "auto", block: "start" });
    });

    it("waits for a part that shows once the page has loaded", async () => {
        const result = showSpot(ask("clients_list"), { moved: true });
        await vi.advanceTimersByTimeAsync(2_000);
        expect(scrolled).not.toHaveBeenCalled();

        part("clients_list");
        await vi.advanceTimersByTimeAsync(1_000);
        expect(await result).toBe("shown");
        expect(scrolled).toHaveBeenCalledTimes(1);
    });

    it("says it couldn't find a part the page doesn't show, and scrolls nowhere", async () => {
        part("clients_charts");
        const report = vi.fn();

        const result = scrollToSpot(ask("clients_list"), null, { moved: false, report, go: vi.fn() });
        await vi.advanceTimersByTimeAsync(WAIT_MS + 500);

        expect(await result).toBe("missing");
        expect(report).toHaveBeenCalledWith("I couldn't find the list of clients on this page.");
        expect(scrolled).not.toHaveBeenCalled();
    });

    it("scrolls to the row of the record it means, in the middle of the screen", async () => {
        const list = part("clients_list", ["client:3", "client:7"]);

        const result = showSpot(ask("clients_list", { kind: "client", id: 7 }), { moved: false });
        await vi.advanceTimersByTimeAsync(1_000);

        expect(await result).toBe("row_shown");
        const row = list.querySelector('[data-proton-row="client:7"]');
        expect(scrolled.mock.contexts[0]).toBe(row);
        expect(scrolled).toHaveBeenCalledWith({ behavior: "smooth", block: "center" });
        expect(row).toHaveClass("proton-spot-lit");
    });

    it("opens the record itself when its row isn't shown in the list, and says so", async () => {
        part("clients_list", ["client:3"]);
        const report = vi.fn();
        const go = vi.fn();

        const result = scrollToSpot(ask("clients_list", { kind: "client", id: 7 }), { path: "/design/clients/7", label: "Acme" }, { moved: false, report, go });
        await vi.advanceTimersByTimeAsync(ROW_WAIT_MS + 500);

        expect(await result).toBe("row_missing");
        expect(go).toHaveBeenCalledWith("/design/clients/7");
        expect(report).toHaveBeenCalledWith("It isn't shown in the list of clients here, so I opened Acme instead.");
        expect(scrolled).not.toHaveBeenCalled();
    });

    it("stops when a newer answer takes over, saying nothing", async () => {
        const report = vi.fn();
        const controller = new AbortController();

        const result = scrollToSpot(ask("clients_list"), null, { moved: false, signal: controller.signal, report, go: vi.fn() });
        controller.abort();
        part("clients_list");
        await vi.advanceTimersByTimeAsync(WAIT_MS + 500);

        expect(await result).toBe("missing");
        expect(report).not.toHaveBeenCalled();
        expect(scrolled).not.toHaveBeenCalled();
    });

    it("looks for nothing but a spot's own name", async () => {
        part("clients_list");

        const result = showSpot(ask('clients_list"], body, [x="'), { moved: false });
        await vi.advanceTimersByTimeAsync(WAIT_MS);

        expect(await result).toBe("missing");
        expect(scrolled).not.toHaveBeenCalled();
    });

    it("finds a part the moment the page shows it, without waiting on a clock", async () => {
        let result: string | null = null;
        void showSpot(ask("clients_list"), { moved: false }).then((r) => { result = r; });
        await vi.advanceTimersByTimeAsync(1_000);
        expect(result).toBeNull();

        part("clients_list");
        await vi.advanceTimersByTimeAsync(0);
        expect(result).toBe("shown");
    });

    it("scrolls again when what loads above the part pushes it down, until the page keeps still", async () => {
        const list = part("clients_list");
        placeAt(list, 400);

        expect(await showSpot(ask("clients_list"), { moved: false })).toBe("shown");
        expect(scrolled).toHaveBeenCalledTimes(1);

        // a chart above it draws: the part moves 300px down, and Proton follows it
        await vi.advanceTimersByTimeAsync(300);
        placeAt(list, 700);
        await vi.advanceTimersByTimeAsync(50);
        expect(scrolled).toHaveBeenCalledTimes(2);
        expect(scrolled.mock.contexts[1]).toBe(list);

        // the page has kept still long enough: a later move is the person's business
        await vi.advanceTimersByTimeAsync(FOLLOW_MS + 100);
        placeAt(list, 900);
        await vi.advanceTimersByTimeAsync(100);
        expect(scrolled).toHaveBeenCalledTimes(2);
    });

    it("follows the part when the page draws it anew, by its name", async () => {
        const first = part("clients_list");

        expect(await showSpot(ask("clients_list"), { moved: false })).toBe("shown");
        first.remove();
        const again = part("clients_list");
        await vi.advanceTimersByTimeAsync(50);

        expect(scrolled).toHaveBeenCalledTimes(2);
        expect(scrolled.mock.contexts[1]).toBe(again);
        expect(again).toHaveClass("proton-spot-lit");
    });

    it("never follows for longer than its limit, however much the page keeps moving", async () => {
        const list = part("clients_list");
        expect(await showSpot(ask("clients_list"), { moved: false })).toBe("shown");

        for (let at = 0; at < FOLLOW_MAX_MS + 1_000; at += 500) {
            placeAt(list, at);
            await vi.advanceTimersByTimeAsync(500);
        }
        const calls = scrolled.mock.calls.length;
        placeAt(list, 99_999);
        await vi.advanceTimersByTimeAsync(500);
        expect(scrolled).toHaveBeenCalledTimes(calls);
    });

    it.each([
        ["scrolls", () => window.dispatchEvent(new WheelEvent("wheel", { deltaY: 120 }))],
        ["types", () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }))],
        ["clicks", () => document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }))],
    ])("stops following at once when the person %s themselves", async (_, act) => {
        const list = part("clients_list");
        placeAt(list, 400);
        expect(await showSpot(ask("clients_list"), { moved: false })).toBe("shown");

        act();
        placeAt(list, 700);
        await vi.advanceTimersByTimeAsync(500);

        expect(scrolled).toHaveBeenCalledTimes(1);
    });

    it("stops following when a newer answer takes over", async () => {
        const controller = new AbortController();
        const list = part("clients_list");
        expect(await showSpot(ask("clients_list"), { moved: false, signal: controller.signal })).toBe("shown");

        controller.abort();
        placeAt(list, 700);
        await vi.advanceTimersByTimeAsync(500);

        expect(scrolled).toHaveBeenCalledTimes(1);
    });

    /** A strip of figures, each marked by its name. */
    function strip(spot: string, ...figures: string[]) {
        const element = part(spot);
        return figures.map((name) => {
            const figure = document.createElement("div");
            figure.setAttribute("data-proton-figure", name);
            element.appendChild(figure);
            return figure;
        });
    }

    it("scrolls to the one figure it means, leaving the others and the strip unlit", async () => {
        const [revenue, profit] = strip("financials_figures", "revenue", "profit");

        const result = showSpot({ spot: "financials_figures", figure: "profit", label: "the figures" }, { moved: false });
        await vi.advanceTimersByTimeAsync(1_000);

        expect(await result).toBe("shown");
        expect(scrolled.mock.contexts[0]).toBe(profit);
        expect(profit).toHaveClass("proton-spot-lit");
        expect(revenue).not.toHaveClass("proton-spot-lit");
        expect(profit.parentElement).not.toHaveClass("proton-spot-lit");
    });

    it("lights a figure on every platform that shows it", async () => {
        const [facebook, , instagram] = strip("social_figures", "reach", "views", "reach");

        void showSpot({ spot: "social_figures", figure: "reach", label: "the figures" }, { moved: false });
        await vi.advanceTimersByTimeAsync(1_000);
        expect(facebook).toHaveClass("proton-spot-lit");
        expect(instagram).toHaveClass("proton-spot-lit");

        await vi.advanceTimersByTimeAsync(LIT_MS);
        expect(document.querySelectorAll(".proton-spot-lit")).toHaveLength(0);
    });

    it("lights the whole strip when it doesn't show the figure here", async () => {
        const [revenue] = strip("financials_figures", "revenue");

        void showSpot({ spot: "financials_figures", figure: "labour", label: "the figures" }, { moved: false });
        await vi.advanceTimersByTimeAsync(1_000);

        expect(revenue.parentElement).toHaveClass("proton-spot-lit");
    });

    it("presses the tab a strip is kept behind, then scrolls to it", async () => {
        const tab = document.createElement("button");
        tab.setAttribute("data-proton-shows", "dashboard_activity");
        tab.setAttribute("aria-selected", "false");
        tab.addEventListener("click", () => {
            tab.setAttribute("aria-selected", "true");
            part("dashboard_activity");
        });
        document.body.appendChild(tab);

        const result = showSpot(ask("dashboard_activity"), { moved: false });
        await vi.advanceTimersByTimeAsync(1_000);

        expect(await result).toBe("shown");
        expect(scrolled.mock.contexts[0]).toBe(document.querySelector('[data-proton-spot="dashboard_activity"]'));
    });

    it("opens a folded part as the person would, then scrolls to it", async () => {
        const { element, button } = folded("hours_balance");

        const result = showSpot(ask("hours_balance"), { moved: false });
        await vi.advanceTimersByTimeAsync(100);

        expect(await result).toBe("shown");
        expect(button).toHaveAttribute("aria-expanded", "true");
        expect(scrolled.mock.contexts[0]).toBe(element);
    });

    it("says so in the chat when a folded part won't open, and scrolls nowhere", async () => {
        folded("hours_balance", false);
        const report = vi.fn();

        const result = scrollToSpot({ spot: "hours_balance", label: "the hours balance" }, null, { moved: false, report, go: vi.fn() });
        await vi.advanceTimersByTimeAsync(OPEN_MS + 100);

        expect(await result).toBe("closed");
        expect(report).toHaveBeenCalledWith("The hours balance is folded away on this page, and I couldn't open it.");
        expect(scrolled).not.toHaveBeenCalled();
    });
});
