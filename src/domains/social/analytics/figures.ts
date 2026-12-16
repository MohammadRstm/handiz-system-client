import { addDays, companyToday, fmtNumber, MINUS } from "@/shared/format/time";
import type { AdDimension, AudienceKind, Confidence, FindingKind, FindingTone, ItemFormat, PaidResult, Standing, Weekday } from "./analyticsApi";

/** A figure the platform gave, or a dash when it didn't: never 0 for a figure nobody reported. */
export const fmtFigure = (value: number | null | undefined) => (value == null ? "–" : fmtNumber(value));

/** A change with its sign ("+12", "−3"), or nothing when the API has none. */
export function fmtChange(change: number | null | undefined): string {
    if (change == null) return "";
    return change > 0 ? `+${fmtNumber(change)}` : change < 0 ? `${MINUS}${fmtNumber(-change)}` : "0";
}

/** The API's interaction rate (interactions for every hundred reached), or a dash when it has none. */
export const fmtRate = (rate: number | null | undefined) => (rate == null ? "–" : `${rate.toFixed(rate >= 10 ? 1 : 2)}%`);

/** How a figure moved against the span before, as the API worked it out ("+25%", "−3.5%"). */
export function fmtPercent(change: number | null | undefined): string {
    if (change == null) return "";
    const size = Math.abs(change).toFixed(Math.abs(change) >= 10 ? 0 : 1);
    return change > 0 ? `+${size}%` : change < 0 ? `${MINUS}${size}%` : "0%";
}

/** A post's reach as a multiple of its usual ("×1.8"). */
export const fmtTimes = (ratio: number) => `×${ratio.toFixed(ratio >= 10 ? 0 : 1)}`;

/** Milliseconds of watching as seconds or minutes ("6.4 s", "2 min 5 s"). */
export function fmtWatch(ms: number | null | undefined): string {
    if (ms == null) return "–";
    const seconds = ms / 1000;
    if (seconds < 60) return `${seconds.toFixed(seconds < 10 ? 1 : 0)} s`;
    if (seconds < 3600) return `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s`;
    return `${fmtNumber(Math.round(seconds / 3600))} h`;
}

export const FORMAT_NAME: Record<ItemFormat, string> = {
    picture: "Picture", carousel: "Carousel", video: "Video", reel: "Reel", story: "Story", text: "Text", link: "Link",
};

/** How far a comparison can be trusted, in the page's words. */
export const CONFIDENCE: Record<Confidence, { label: string; hint: string }> = {
    not_enough: { label: "Not enough yet", hint: "Fewer than 5 posts stand behind this, so it isn't a finding yet." },
    early_signal: { label: "Early signal", hint: "5 to 14 posts stand behind this: a first sign, not a fact." },
    reliable: { label: "Reliable", hint: "15 or more posts stand behind this." },
};

export const STANDING: Record<Standing, { label: string; hint: string }> = {
    settling: { label: "Still settling", hint: "Out less than 2 days: its figures are still moving, so it isn't compared yet." },
    unknown: { label: "No comparison yet", hint: "Too few posts like it (or no reach) to say what is usual." },
    below: { label: "Below its usual", hint: "Reached 0.8 times, or less, of what posts of its format usually reach at its age." },
    usual: { label: "About usual", hint: "Reached about what posts of its format usually reach at its age." },
    above: { label: "Above its usual", hint: "Reached 1.25 times, or more, of what posts of its format usually reach at its age." },
};

/** A share the API worked out, in hundredths ("63.2%"). */
export const fmtShare = (share: number) => `${share.toFixed(share >= 10 || share === 0 ? 0 : 1)}%`;

/** A block of hours in company time ("18:00–21:00"). */
export const fmtHours = (from: number, hours: number) => `${String(from).padStart(2, "0")}:00–${String(from + hours).padStart(2, "0")}:00`;

const regions = typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames(["en"], { type: "region" }) : null;

/** A country's name from the two-letter code the platforms give; the code itself when it isn't one. */
export function countryName(code: string): string {
    try {
        return (/^[A-Za-z]{2}$/.test(code) && regions?.of(code.toUpperCase())) || code;
    } catch {
        return code;
    }
}

const CONTENT_TYPE: Record<string, string> = { POST: "Posts", REEL: "Reels", STORY: "Stories", AD: "Ads", CAROUSEL_CONTAINER: "Carousels", IGTV: "Videos", LIVE: "Live", DEFAULT_DO_NOT_USE: "Other" };

/** Instagram's own name for a kind of content, in the page's words. */
export const contentTypeName = (key: string) => CONTENT_TYPE[key.toUpperCase()] ?? key;

export const AUDIENCE: Record<AudienceKind, { label: string; hint: string }> = {
    followers: { label: "Followers", hint: "The people who follow the account." },
    reached: { label: "Reached", hint: "The people the account reached in the last 30 days, followers or not." },
    engaged: { label: "Engaged", hint: "The people who interacted with the account in the last 30 days." },
};

export const WEEKDAYS: Weekday[] = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

export const WEEKDAY_NAME: Record<Weekday, string> = {
    monday: "Monday", tuesday: "Tuesday", wednesday: "Wednesday", thursday: "Thursday", friday: "Friday", saturday: "Saturday", sunday: "Sunday",
};

/** What a goal's result is called, and what its cost is the cost of. */
export const PAID_RESULT: Record<PaidResult, { label: string; cost: string }> = {
    impressions: { label: "Impressions", cost: "Cost per 1,000 impressions" },
    messages: { label: "Chats started", cost: "Cost per chat" },
    leads: { label: "Leads", cost: "Cost per lead" },
};

export const AD_DIMENSION: Record<AdDimension, string> = {
    platform: "Platform", position: "Position", age_gender: "Age and gender", country: "Country",
};

const titled = (word: string) => word.split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

/** A part of a split in words: "instagram.feed" is Instagram · Feed, "25-34.female" is 25-34 · Women, "LB" is Lebanon. */
export function adPartName(dimension: AdDimension, key: string): string {
    if (dimension === "country") return countryName(key);
    const parts = key.split(".");
    if (dimension === "age_gender") {
        const gender = { female: "Women", male: "Men" }[parts[1]?.toLowerCase() ?? ""] ?? "Unknown";
        return `${parts[0]} · ${gender}`;
    }
    return parts.map(titled).join(" · ");
}

export const FINDING_KIND: Record<FindingKind, string> = {
    trend: "Reach", strategy: "Formats", underperformance: "Under its usual", boost: "Worth boosting", schedule: "Timing",
};

export const FINDING_TONE: Record<FindingTone, string> = { good: "Going well", try: "Try this", look: "Needs a look" };

export const posts = (count: number) => (count === 1 ? "1 post" : `${fmtNumber(count)} posts`);

export type RangeKey = "7d" | "30d" | "90d" | "custom";

export const PRESETS: { value: Exclude<RangeKey, "custom">; label: string; days: number }[] = [
    { value: "7d", label: "7 days", days: 7 },
    { value: "30d", label: "30 days", days: 30 },
    { value: "90d", label: "90 days", days: 90 },
];

export type WorkspaceRangeKey = "7d" | "28d" | "90d" | "custom";

/** The Analytics workspace's periods. 7 and 28 days are the spans Facebook counts people over itself, so its reach there is exact. */
export const WORKSPACE_PRESETS: { value: Exclude<WorkspaceRangeKey, "custom">; label: string; days: number }[] = [
    { value: "7d", label: "7 days", days: 7 },
    { value: "28d", label: "28 days", days: 28 },
    { value: "90d", label: "90 days", days: 90 },
];

/** The last few days ending today: the figures are read once a day, so today already has its posts. */
export function presetRange(days: number, today = companyToday()) {
    return { from: addDays(today, -(days - 1)), to: today };
}
