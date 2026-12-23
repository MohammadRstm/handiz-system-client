import ProtonMarkdown from "./ProtonMarkdown";
import { unfinished } from "./protonText";
import { useTyping } from "./useTyping";

type TypedAnswerProps = {
    text: string;
    /** More of it is still to come. */
    writing: boolean;
    /** It is new to the reader: typed from its first word, each word fading in. Otherwise what is there just shows. */
    fresh: boolean;
};

/** An answer of Proton's as it is written. What comes with it (its cards, charts and buttons) waits for the last word. */
export default function TypedAnswer({ text, writing, fresh }: TypedAnswerProps) {
    const { shown, typing, still } = useTyping(text, fresh);
    return <ProtonMarkdown text={writing || typing ? unfinished(shown) : shown} fade={fresh && !still} typing={typing} />;
}
