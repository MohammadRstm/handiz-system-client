import { money } from "@/shared/format/money";
import type { SocialAssetOrigin, SocialGeneration, SocialGenerationKind } from "./libraryApi";

/** What each of Higgsfield's recipes makes, in the order they are offered. */
export const KIND_WORDS: Record<SocialGenerationKind, { label: string; hint: string }> = {
    animate: { label: "A short video", hint: "The camera moves slowly over the picture, or only the trees, water and clouds move." },
    transition: {
        label: "From one picture to another",
        hint: "One continuous shot from this picture to a second taken from about the same place: day to night, an empty room furnished, or a render to the house as built.",
    },
    relight: { label: "Another light", hint: "The same picture at another time of day or in other weather." },
    stage: { label: "A room furnished", hint: "An empty room, furnished. It shows what the room could be: never caption it as built work." },
};

/** What was done, as a library item made by it is described. */
const DONE: Record<SocialGenerationKind, string> = {
    animate: "Animated",
    transition: "A transition",
    relight: "Relit",
    stage: "Staged",
};

const PRESETS: Record<string, string> = {
    push_in: "Push in",
    orbit: "Orbit",
    pan: "Pan",
    rise: "Rise",
    gentle_life: "Still camera, gentle movement",
    smooth: "Smooth",
    day_to_night: "Day to night",
    empty_to_furnished: "Empty to furnished",
    golden_hour: "Golden hour",
    dusk: "Dusk",
    night: "Night",
    overcast: "Overcast",
    rain: "Rain",
    contemporary: "Contemporary",
    warm_minimal: "Warm minimal",
    classic: "Classic",
    mediterranean: "Mediterranean",
};

/** Which picture a transition should end on, for each of its presets. */
const ENDS_ON: Record<string, string> = {
    smooth: "Pick a picture taken from about the same place, or Higgsfield invents what lies between them.",
    day_to_night: "Pick this picture's dusk or night version: make it with Another light first.",
    empty_to_furnished: "Pick this room furnished: make it with A room furnished first.",
};

/** What a transition's end picture should be; null for a preset with no advice. */
export const endsOnWords = (preset: string): string | null => ENDS_ON[preset] ?? null;

/** A preset's name; one the client doesn't know yet is shown as the API names it. */
export const presetWord = (preset: string) => preset === "own" ? "Own prompt" : PRESETS[preset] ?? preset.replace(/_/g, " ");

/** "Relit (golden hour) from Lobby": what a library item made with AI was made from. */
export const madeFromWords = (origin: Pick<SocialAssetOrigin, "kind" | "preset" | "source">) =>
    `${DONE[origin.kind]} (${presetWord(origin.preset).toLowerCase()}) from ${origin.source.name}`;

/** A job as a line: "A short video of Lobby". */
export const jobWords = (job: Pick<SocialGeneration, "kind" | "source">) => `${KIND_WORDS[job.kind].label} of ${job.source.name}`;

/** A price in dollars, to the cent: "$0.56", "$50.00". */
export const usd = (amount: number) => money.exact(amount, "USD", { cents: true, twoDecimals: true });
