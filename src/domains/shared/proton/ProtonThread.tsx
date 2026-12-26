import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { errorMessage } from "@/api/errors";
import { Link } from "react-router";
import Icon from "@/shared/icons/Icon";
import { cx } from "@/shared/utils/cx";
import ActionCard from "./ActionCard";
import ProtonWelcome from "./ProtonWelcome";
import ProtonFollowUpLine from "./ProtonFollowUpLine";
import ProtonMemoryLine from "./ProtonMemoryLine";
import SourcesNote from "./SourcesNote";
import EvidenceLine from "./guidance/EvidenceLine";
import { ToolsInUse, ToolsUsed } from "./ToolsUsed";
import TypedAnswer from "./TypedAnswer";
import { useRemember, type ProtonPendingAction, type ProtonRef } from "./protonApi";
import type { ProtonChat, ProtonTurn } from "./protonChat";
import { celebrate, changeChat, useProton } from "./protonStore";
import { useFollowBottom } from "./useFollowBottom";
import type { ProtonConversation } from "./useProtonConversation";

// the charts load with the first answer that has one
const ProtonBlocks = lazy(() => import("./ProtonBlocks"));

type ProtonThreadProps = {
    chat: ProtonChat;
    conversation: ProtonConversation;
    linkOf: (ref: ProtonRef) => string | null;
    /** The answer as it is being written, while a question is answered. */
    draft: string | null;
    /** What Proton is doing for it, in the server's words. */
    status: string | null;
    /** A question has taken a while: say so. */
    stillLooking: boolean;
    /** The thread fills a page: charts and tables are shown in full rather than small. */
    wide?: boolean;
};

/** Cards for the same change (the same kind, on the same record): the API keeps only the newest of them. */
const sameChange = (card: ProtonPendingAction) => `${card.tool}:${card.target?.type ?? ""}:${card.target?.id ?? ""}`;

/** The answer as far as it is written, shown the way it will be once it is finished. */
const unfinishedTurn = (text: string, askedAt: number | null): ProtonTurn => ({
    from: "proton", text, askedAt, refs: [], sources: [], cards: [], choices: [], quickReplies: [], suggestions: [], did: null, blocks: [],
});

/** An answer keeps its key from its first word on, so finishing it doesn't draw it again. */
const keyOf = (turn: ProtonTurn, i: number) => (turn.from === "proton" && turn.askedAt ? `answer-${turn.askedAt}` : i);

/** The conversation itself: what was asked and answered, the buttons of the newest reply, and any proposed changes. */
export default function ProtonThread({ chat, conversation, linkOf, draft, status, stillLooking, wide }: ProtonThreadProps) {
    const thread = useRef<HTMLDivElement>(null);
    const { askedAt, tools, tool } = useProton();
    // a later proposal for the same change replaces a card; other cards stay open. Only the newest reply's buttons can be pressed.
    const newest = new Map<string, string>();
    for (const turn of chat.turns) {
        if (turn.from === "proton") for (const card of turn.cards) newest.set(sameChange(card), card.id);
    }
    const lastTurn = chat.turns.length - 1;
    const remember = useRemember();
    // what became of "Remember this" under each message, by its place in the chat
    const [remembered, setRemembered] = useState<Record<number, string>>({});
    const keep = (i: number, text: string) => {
        if (!chat.conversationId) return;
        remember.mutate({ conversationId: chat.conversationId, text }, {
            onSuccess: () => setRemembered((r) => ({ ...r, [i]: "I'll remember that." })),
            onError: (error) => setRemembered((r) => ({ ...r, [i]: errorMessage(error) })),
        });
    };
    const pending = conversation.pending;

    // the thread follows new text only while the reader is at the bottom, so reading further up isn't interrupted;
    // their own new question always brings them down
    const { follow, toBottom, away } = useFollowBottom(thread);
    const askedLast = chat.turns.at(-1)?.from === "you";
    useEffect(() => {
        if (askedLast) toBottom();
        else follow();
    }, [chat.turns.length, askedLast, follow, toBottom]);

    // Only an answer this thread saw from its first word is typed out: one already here when it opened, or half-way
    // when the panel was opened again, just shows.
    const [joined] = useState(draft ? askedAt : null);
    const [watched, setWatched] = useState<number | null>(null);
    if (askedAt != null && askedAt !== joined && askedAt !== watched) setWatched(askedAt);
    const turns = pending && draft ? [...chat.turns, unfinishedTurn(draft, askedAt)] : chat.turns;

    return (
        <div className="proton-thread" ref={thread}>
            {chat.turns.length === 0 && <ProtonWelcome onAsk={conversation.question} linkOf={linkOf} disabled={pending} />}
            {turns.map((turn, i) => turn.from === "note" ? (
                <div key={keyOf(turn, i)} className="proton-note muted" role="status">{turn.text}</div>
            ) : (
                <div key={keyOf(turn, i)} className={cx("proton-turn", turn.from)}>
                    <div className={cx("msg-bubble", turn.from === "you" && "mine", i > lastTurn && "proton-draft")}>
                        {turn.from === "proton"
                            ? <TypedAnswer text={turn.text} writing={i > lastTurn} fresh={turn.askedAt != null && turn.askedAt === watched} />
                            : (
                                <div className="msg-text" dir="auto">
                                    {turn.from === "you" && turn.said && <span className="proton-said" title="Said, not typed"><Icon name="mic" /></span>}
                                    {turn.text}
                                </div>
                            )}
                        {turn.from === "proton" && turn.refs.length > 0 && (
                            <div className="chips proton-refs">
                                {turn.refs.map((ref) => {
                                    const to = linkOf(ref);
                                    return to
                                        ? <Link key={`${ref.type}-${ref.id}`} className="chip" to={to}>{ref.name}</Link>
                                        : <span key={`${ref.type}-${ref.id}`} className="chip">{ref.name}</span>;
                                })}
                            </div>
                        )}
                        {turn.from === "proton" && (turn.choices.length > 0 || turn.quickReplies.length > 0) && (
                            <div className="proton-choices" role="group" aria-label="Options">
                                {turn.choices.map((choice) => (
                                    <button
                                        key={`${choice.type}-${choice.id}`}
                                        className="btn btn-sm"
                                        disabled={i !== lastTurn || pending}
                                        onClick={() => conversation.pick(choice)}
                                    >
                                        {choice.label}{choice.detail && <span className="muted"> · {choice.detail}</span>}
                                    </button>
                                ))}
                                {turn.quickReplies.map((option) => (
                                    <button key={option.reply} className="btn btn-sm" disabled={i !== lastTurn || pending} onClick={() => conversation.reply(option)}>
                                        {option.label}
                                    </button>
                                ))}
                            </div>
                        )}
                        {turn.from === "proton" && turn.evidence && (
                            <EvidenceLine evidence={turn.evidence} newest={i === lastTurn}
                                onOpen={(place) => conversation.show(i, place, place === turn.evidence?.main)}
                                onBack={() => turn.evidence?.opened?.from && conversation.back(i, turn.evidence.opened.from)} />
                        )}
                        {turn.from === "proton" && <SourcesNote sources={turn.sources} />}
                        {turn.from === "proton" && <ToolsUsed tools={turn.tools} />}
                        {turn.from === "proton" && turn.did && <div className="muted proton-did" role="status">{turn.did}</div>}
                    </div>
                    {turn.from === "proton" && turn.blocks.length > 0 && (
                        <Suspense fallback={<div className="muted proton-block-more">Drawing the figures…</div>}>
                            <ProtonBlocks blocks={turn.blocks} linkOf={linkOf} wide={wide} />
                        </Suspense>
                    )}
                    {turn.from === "proton" && turn.memory?.map((change) => (
                        <ProtonMemoryLine key={`${change.kind}:${change.noteId}`} change={change} />
                    ))}
                    {turn.from === "proton" && turn.commitments?.map((change) => (
                        <ProtonFollowUpLine key={`${change.kind}:${change.commitment.id}`} change={change} />
                    ))}
                    {turn.from === "you" && chat.conversationId && (
                        remembered[i]
                            ? <div className="muted proton-remembered" role="status">{remembered[i]}</div>
                            : <button className="btn btn-quiet btn-sm proton-remember" disabled={remember.isPending} onClick={() => keep(i, turn.text)}>Remember this</button>
                    )}
                    {turn.from === "proton" && chat.conversationId && turn.cards.map((card) => (
                        <ActionCard
                            key={card.id}
                            action={card}
                            conversationId={chat.conversationId!}
                            state={chat.actions[card.id] ?? { kind: "open" }}
                            replaced={newest.get(sameChange(card)) !== card.id}
                            onDecided={(state) => {
                                changeChat((c) => ({ ...c, actions: { ...c.actions, [card.id]: state } }));
                                if (state.kind === "done") celebrate();
                            }}
                        />
                    ))}
                    {turn.from === "proton" && i === lastTurn && turn.suggestions.length > 0 && (
                        <div className="proton-choices proton-suggestions" role="group" aria-label="Suggested replies">
                            {turn.suggestions.map((suggestion, index) => (
                                <button key={suggestion} className="btn btn-sm btn-quiet" disabled={pending} onClick={() => conversation.suggest(suggestion, index)}>
                                    {suggestion}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            ))}
            {pending && (
                <div className="proton-turn proton">
                    <ToolsInUse tools={tools} current={tool} />
                    <div className="muted proton-typing">
                        <span className="proton-dots" aria-hidden="true"><i /><i /><i /></span>
                        <span>{status ?? (stillLooking ? "Still looking…" : "Looking into it…")}</span>
                    </div>
                </div>
            )}
            {away && (
                <div className="proton-latest">
                    <button className="icon-btn" onClick={toBottom} aria-label="Go to the newest message" title="Go to the newest message">
                        <Icon name="arrowDown" />
                    </button>
                </div>
            )}
        </div>
    );
}
