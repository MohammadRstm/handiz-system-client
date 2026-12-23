import { Fragment, memo, type ReactNode } from "react";
import { cx } from "@/shared/utils/cx";
import { blocksOf, INLINE, type MdItem } from "./protonText";

/**
 * Plain text or, in an answer being typed, each word on its own, so a new one fades in. The keys count from the start
 * of the text: a word already there stays as it is while more follow it.
 */
function words(text: string, key: number, fade: boolean): ReactNode {
    if (!fade) return text;
    return (
        <Fragment key={key}>
            {text.split(/(\s+)/).map((word, i) => (word.trim() ? <span key={i} className="proton-word">{word}</span> : word))}
        </Fragment>
    );
}

/** One line's bold, italic and code, as elements; the rest is text. */
function inline(text: string, fade: boolean): ReactNode[] {
    const parts: ReactNode[] = [];
    let at = 0;
    for (const m of text.matchAll(INLINE)) {
        const index = m.index ?? 0;
        if (index > at) parts.push(words(text.slice(at, index), at, fade));
        const [, bold, boldU, code, italic, italicU] = m;
        const strong = bold ?? boldU;
        if (strong != null) parts.push(<strong key={index}>{inline(strong, fade)}</strong>);
        else if (code != null) parts.push(<code key={index}>{code}</code>);
        else parts.push(<em key={index}>{inline(italic ?? italicU ?? "", fade)}</em>);
        at = index + m[0].length;
    }

    if (at < text.length) parts.push(words(text.slice(at), at, fade));
    return parts;
}

function Items({ items, fade }: { items: MdItem[]; fade: boolean }) {
    return items.map((item, i) => (
        <li key={i}>
            {inline(item.text, fade)}
            {item.sub.length > 0 && <ul>{item.sub.map((sub, j) => <li key={j}>{inline(sub, fade)}</li>)}</ul>}
        </li>
    ));
}

type ProtonMarkdownProps = {
    text: string;
    /** Each word fades in as it is added. */
    fade?: boolean;
    /** Its last word isn't there yet: what follows the answer stays hidden until it is. */
    typing?: boolean;
};

/** An answer of Proton's, drawn from its markdown as elements, never as HTML. Memoised: a chat's older answers don't change. */
export default memo(function ProtonMarkdown({ text, fade = false, typing = false }: ProtonMarkdownProps) {
    return (
        <div className={cx("msg-text proton-md", typing && "typing")} dir="auto">
            {blocksOf(text).map((block, i) => {
                switch (block.kind) {
                    case "h":
                        return <p key={i} className="proton-md-h"><strong>{inline(block.text, fade)}</strong></p>;
                    case "ul":
                        return <ul key={i}><Items items={block.items} fade={fade} /></ul>;
                    case "ol":
                        return <ol key={i} start={block.start === 1 ? undefined : block.start}><Items items={block.items} fade={fade} /></ol>;
                    default:
                        return (
                            <p key={i}>
                                {block.lines.map((line, j) => <Fragment key={j}>{j > 0 && <br />}{inline(line, fade)}</Fragment>)}
                            </p>
                        );
                }
            })}
        </div>
    );
});
