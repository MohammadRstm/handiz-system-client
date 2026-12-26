import { describe, expect, it } from "vitest";
import table from "@/api/protonSpots.json";
import schema from "@/api/schema.d.ts?raw";

/**
 * The API's spots table and the app's markers stay together (22 Dec 2026): the table is the API's own (written by
 * `npm run api:types`), and every spot in it is marked by some part of the app, so a marker removed or renamed fails
 * here instead of leaving Proton to say it couldn't find the part. protonSpotPages.test.tsx checks each one is on the
 * page the API opens it on.
 */

const spots = Object.keys(table);
const figures = [...new Set(Object.values(table as Record<string, { figures?: string[] }>).flatMap((spot) => spot.figures ?? []))];

/** The app's own code: its pages and components, without tests, the API's types or Proton's own scrolling. */
const sources = import.meta.glob<string>(
    ["/src/**/*.{ts,tsx}", "!/src/**/*.test.{ts,tsx}", "!/src/api/**", "!/src/test/**", "!/src/domains/shared/proton/**"],
    { query: "?raw", import: "default", eager: true },
);

/** The lines that mark a part or a figure: spotProps("x"), spot="x", a list's { spot: "x" }, a ternary between two, figure: "x". */
const marking = Object.values(sources).flatMap((text) => text.split(/\r?\n/).filter((line) => /spot|figure/i.test(line)));

describe("Proton's spots table", () => {
    it("is the API's own: the same spots as its ProtonSpot type", () => {
        const union = /\bProtonSpot: ([^;]+);/.exec(schema)?.[1];
        expect(union, "schema.d.ts has no ProtonSpot type").toBeTruthy();
        expect(spots.sort()).toEqual([...union!.matchAll(/"([a-z0-9_]+)"/g)].map((m) => m[1]).sort());
    });

    it.each(spots)("has %s marked on a part of the app", (spot) => {
        expect(marking.some((line) => line.includes(`"${spot}"`)),
            `No part of the app is marked ${spot}: mark it with spotProps("${spot}") (or a shared component's spot prop), `
            + "or take its row out of ID-Indetails.api/Proton/Ui/ProtonSpots.cs and run npm run api:types.").toBe(true);
    });

    it.each(figures)("has the figure %s marked on a strip", (figure) => {
        expect(marking.some((line) => line.includes("figure") && line.includes(`"${figure}"`)),
            `No figure in the app is marked ${figure}: give it figure: "${figure}" where its strip is drawn, or take it out of `
            + "ID-Indetails.api/Proton/Ui/ProtonSpots.cs and run npm run api:types.").toBe(true);
    });

    it("reads the app's code", () => {
        // a glob that matched nothing would pass every spot above without looking
        expect(Object.keys(sources).length).toBeGreaterThan(100);
    });
});
