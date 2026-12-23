import { useState } from "react";
import { RankBars } from "@/shared/components/Charts/Bars";
import Panel from "@/shared/components/Data/Panel";
import { ChipGroup, Segmented } from "@/shared/components/Forms/Filters";
import { fmtNumber } from "@/shared/format/time";
import { PLATFORM_NAME } from "../posts/postRules";
import { PlatformName } from "../PlatformLogo";
import type { Content, FormatPerformance, ItemFormat, PillarPerformance, PostCard } from "./analyticsApi";
import { CONFIDENCE, fmtRate, FORMAT_NAME, posts } from "./figures";
import PostCardView from "./PostCardView";
import PostsTable from "./PostsTable";

type Measure = "reach" | "rate";
type Sort = "strongest" | "weakest" | "newest";
type Group = { key: string; label: string; platform: FormatPerformance["platform"]; row: FormatPerformance | PillarPerformance };

const SHOWN = 12;
/** Fewer posts than this behind a comparison and the API doesn't call it one. */
const NEEDED = 5;

/**
 * What kind of content works: formats and pillars compared by the API's medians, each with the posts behind it, and
 * every post as a card set against its usual. The page orders and filters; it works out no figure.
 */
export default function ContentTab({ data, onImageFailed }: { data: Content; onImageFailed: () => void }) {
    const [measure, setMeasure] = useState<Measure>("reach");
    const formats: Group[] = data.formats.map((f) => ({ key: `${f.platform}-${f.format}`, label: FORMAT_NAME[f.format], platform: f.platform, row: f }));
    const pillars: Group[] = data.pillars.map((p) => ({ key: `${p.platform}-${p.pillar ?? ""}`, label: p.pillar ?? "No pillar", platform: p.platform, row: p }));
    const tools = (
        <Segmented value={measure} onChange={setMeasure} aria-label="Measure"
            options={[{ value: "reach", label: "Median reach" }, { value: "rate", label: "Interaction rate" }]} />
    );
    return (
        <div className="sa">
            {data.posts.length === 0 ? (
                <Panel><p className="muted">Nothing went out in this period.</p></Panel>
            ) : (
                <>
                    <div className="sa-grid">
                        <Compared title="By format" groups={formats} measure={measure} tools={tools} />
                        <Compared title="By pillar" groups={pillars} measure={measure} />
                    </div>
                    <Posts key={`${data.from}-${data.to}`} cards={data.posts} onImageFailed={onImageFailed} />
                </>
            )}
        </div>
    );
}

/** One comparison, platform by platform. A kind with too few posts behind it is named with what it still needs, never drawn as a finding. */
function Compared({ title, groups, measure, tools }: { title: string; groups: Group[]; measure: Measure; tools?: React.ReactNode }) {
    const platforms = [...new Set(groups.map((g) => g.platform))];
    const valueOf = (g: Group) => (measure === "reach" ? g.row.medianReach : g.row.interactionRate);
    return (
        <Panel title={title} tools={tools}
            sub={measure === "reach" ? "The middle post's reach. Reach is never added up: people overlap." : "Interactions for every hundred people reached: the middle post."}>
            {platforms.map((platform) => {
                const mine = groups.filter((g) => g.platform === platform);
                const drawn = mine.filter((g) => g.row.confidence !== "not_enough" && valueOf(g) != null).sort((a, b) => valueOf(b)! - valueOf(a)!);
                const waiting = mine.filter((g) => !drawn.includes(g));
                return (
                    <div key={platform} className="sa-compared" role="group" aria-label={`${title}, ${PLATFORM_NAME[platform]}`}>
                        <div className="sa-compared-head"><PlatformName platform={platform} size={15} /></div>
                        {drawn.length > 0 && (
                            <RankBars unit={measure === "reach" ? "Median reach" : "Interaction rate"} format={measure === "reach" ? fmtNumber : fmtRate}
                                items={drawn.map((g) => ({
                                    id: g.key, label: g.label, value: valueOf(g)!,
                                    node: (
                                        <span className="trunc" title={CONFIDENCE[g.row.confidence].hint}>
                                            {g.label} <span className="muted">· {posts(g.row.sample)} · {CONFIDENCE[g.row.confidence].label}</span>
                                        </span>
                                    ),
                                }))} />
                        )}
                        {waiting.length > 0 && (
                            <ul className="sa-waiting muted">
                                {waiting.map((g) => <li key={g.key}>{g.label}: {needs(g.row)}</li>)}
                            </ul>
                        )}
                    </div>
                );
            })}
        </Panel>
    );
}

/** Why a kind isn't compared yet, from the API's own sample. */
function needs(row: FormatPerformance | PillarPerformance): string {
    if (row.sample >= NEEDED) return "no figure to compare yet";
    const more = NEEDED - row.sample;
    return `${posts(row.posts)} out, ${row.sample} that can be compared. Needs ${more} more.`;
}

function Posts({ cards, onImageFailed }: { cards: PostCard[]; onImageFailed: () => void }) {
    const [view, setView] = useState<"cards" | "table">("cards");
    const [sort, setSort] = useState<Sort>("strongest");
    const [format, setFormat] = useState<ItemFormat | "all">("all");
    const [pillar, setPillar] = useState("all");
    const [shown, setShown] = useState(SHOWN);
    const formats = [...new Set(cards.map((c) => c.format))];
    const pillars = [...new Set(cards.map((c) => c.pillar).filter((p): p is string => !!p))].sort();
    const matching = cards.filter((c) => (format === "all" || c.format === format) && (pillar === "all" || c.pillar === pillar));
    // the API's own ratio orders them; a post with none goes last, in the order the API gave (newest first)
    const ordered = sort === "newest" ? matching : [...matching].sort((a, b) => {
        if (a.againstUsual == null || b.againstUsual == null) return (a.againstUsual == null ? 1 : 0) - (b.againstUsual == null ? 1 : 0);
        return sort === "strongest" ? b.againstUsual - a.againstUsual : a.againstUsual - b.againstUsual;
    });
    const reset = () => setShown(SHOWN);
    return (
        <Panel spot="social_post_results" title="Posts" sub="Each place a post went out in this period, set against what posts of its format usually reach at the same age."
            tools={<Segmented value={view} onChange={setView} aria-label="View" options={[{ value: "cards", label: "Cards" }, { value: "table", label: "Table" }]} />}>
            {view === "table" ? <PostsTable rows={cards} /> : (
                <>
                    <div className="filters">
                        <Segmented value={sort} onChange={(v) => { setSort(v); reset(); }} aria-label="Order"
                            options={[{ value: "strongest", label: "Strongest" }, { value: "weakest", label: "Weakest" }, { value: "newest", label: "Newest" }]} />
                        {formats.length > 1 && (
                            <ChipGroup value={format} aria-label="Format" onChange={(v) => { setFormat(v); reset(); }}
                                options={[{ value: "all", label: "All formats" }, ...formats.map((f) => ({ value: f, label: FORMAT_NAME[f] }))]} />
                        )}
                        {pillars.length > 1 && (
                            <ChipGroup value={pillar} aria-label="Pillar" onChange={(v) => { setPillar(v); reset(); }}
                                options={[{ value: "all", label: "All pillars" }, ...pillars.map((p) => ({ value: p, label: p }))]} />
                        )}
                    </div>
                    {ordered.length === 0 ? <p className="muted">No post matches.</p> : (
                        <ul className="sa-posts" aria-label="Posts">
                            {ordered.slice(0, shown).map((card) => <li key={card.targetId}><PostCardView card={card} onImageFailed={onImageFailed} /></li>)}
                        </ul>
                    )}
                    {ordered.length > shown && (
                        <div className="row" style={{ justifyContent: "center", marginTop: 12 }}>
                            <button type="button" className="btn" onClick={() => setShown(shown + SHOWN)}>Show more ({ordered.length - shown} left)</button>
                        </div>
                    )}
                </>
            )}
        </Panel>
    );
}
