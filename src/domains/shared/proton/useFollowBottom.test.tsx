import { act, fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it } from "vitest";
import { useFollowBottom } from "./useFollowBottom";

function Chat() {
    const thread = useRef<HTMLDivElement>(null);
    const { follow, toBottom, away } = useFollowBottom(thread);
    return (
        <div className="proton-scroll" data-testid="box">
            <div ref={thread}>
                <button onClick={follow}>more text</button>
                {away && <button onClick={toBottom}>newest</button>}
            </div>
        </div>
    );
}

/** A 200px window on a thread `height` tall; jsdom lays nothing out, so the sizes are given. */
function open(height: number) {
    render(<Chat />);
    const box = screen.getByTestId("box");
    const size = (h: number) => Object.defineProperty(box, "scrollHeight", { configurable: true, value: h });
    Object.defineProperty(box, "clientHeight", { configurable: true, value: 200 });
    size(height);
    const grow = (h: number) => {
        size(h);
        act(() => screen.getByText("more text").click());
    };
    const scrollTo = (top: number) => {
        box.scrollTop = top;
        fireEvent.scroll(box);
    };
    return { box, grow, scrollTo };
}

describe("following a chat's newest text", () => {
    it("keeps up with it while the reader is at the end", () => {
        const { box, grow } = open(1_000);
        grow(1_100);
        expect(box.scrollTop).toBe(1_100);
        grow(1_300);
        expect(box.scrollTop).toBe(1_300);
        expect(screen.queryByText("newest")).not.toBeInTheDocument();
    });

    // the thread used to follow until the reader was 80px up, so a small scroll was pulled back by the next word
    it("lets go the moment they scroll up, however little, and never pulls them back", () => {
        const { box, grow, scrollTo } = open(1_000);
        scrollTo(800);
        scrollTo(790);
        grow(1_100);
        expect(box.scrollTop).toBe(790);
    });

    it("offers the way back once they are further up, and follows again from there", () => {
        const { box, grow, scrollTo } = open(1_000);
        scrollTo(800);
        scrollTo(400);
        act(() => screen.getByText("newest").click());
        expect(box.scrollTop).toBe(1_000);
        grow(1_200);
        expect(box.scrollTop).toBe(1_200);
    });

    it("picks it up again when they scroll back down to the end", () => {
        const { box, grow, scrollTo } = open(1_000);
        scrollTo(800);
        scrollTo(500);
        scrollTo(780);
        grow(1_100);
        expect(box.scrollTop).toBe(1_100);
    });
});
