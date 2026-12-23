import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

/** This close to the end, scrolling down again picks the newest text back up. */
const NEAR = 40;
/** This far from it, the way back down is offered. */
const FAR = 120;

const scrollerOf = (content: RefObject<HTMLElement | null>) => content.current?.closest<HTMLElement>(".proton-scroll") ?? null;

/**
 * Keeps a growing chat at its newest line, as long as that is where the reader is. The moment they scroll up, by
 * however little, it lets go and never pulls them back; reaching the end again picks it up. `content` is the thread,
 * inside the `.proton-scroll` that scrolls it.
 */
export function useFollowBottom(content: RefObject<HTMLElement | null>) {
    const following = useRef(true);
    const [away, setAway] = useState(false);

    const follow = useCallback(() => {
        const scroller = scrollerOf(content);
        if (!scroller) return;
        if (following.current) scroller.scrollTop = scroller.scrollHeight;
        setAway(!following.current && scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight > FAR);
    }, [content]);

    const toBottom = useCallback(() => {
        following.current = true;
        follow();
    }, [follow]);

    useEffect(() => {
        const scroller = scrollerOf(content);
        if (!scroller || !content.current) return;
        let last = scroller.scrollTop;
        const onScroll = () => {
            const top = scroller.scrollTop;
            const left = scroller.scrollHeight - top - scroller.clientHeight;
            // at the very end it follows, even if it moved up: that is the thread getting shorter, not the reader
            if (left <= 2 || (top > last && left <= NEAR)) following.current = true;
            else if (top < last) following.current = false;
            last = top;
            setAway(!following.current && left > FAR);
        };
        scroller.addEventListener("scroll", onScroll, { passive: true });
        // every way it grows (a word, a card, a chart that loads late) or its window shrinks (a phone's keyboard),
        // seen before the frame is drawn, so the text never jumps
        const sizes = new ResizeObserver(follow);
        sizes.observe(content.current);
        sizes.observe(scroller);
        return () => {
            scroller.removeEventListener("scroll", onScroll);
            sizes.disconnect();
        };
    }, [content, follow]);

    return { follow, toBottom, away };
}
