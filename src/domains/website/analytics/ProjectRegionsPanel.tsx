import { useState } from "react";
import Panel from "@/shared/components/Data/Panel";
import { Segmented } from "@/shared/components/Forms/Filters";
import { fmtNumber } from "@/shared/format/time";
import type { WebsiteAnalytics } from "./analyticsApi";

/*
 * Which projects each region looks at: the report's projectRegions, which Google doesn't give and only the demo server's
 * made-up analytics fill in, so elsewhere the panel isn't shown. Each region's column is shaded by its own share, so a
 * region's favourite projects stand out even where it sends fewer visitors.
 */

type Mode = "views" | "share";
/** The report's projectRegions (WebsiteAnalyticsProjectRegions), until `npm run api:types` runs against an API that has it. */
type ProjectRegions = { regions: string[]; rows: { title: string; path: string; views: number[]; total: number }[] };

export default function ProjectRegionsPanel({ data }: { data: WebsiteAnalytics }) {
    const [mode, setMode] = useState<Mode>("share");
    const regions = (data as WebsiteAnalytics & { projectRegions?: ProjectRegions }).projectRegions;
    if (!regions?.rows.length) return null;

    const columnTotals = regions.regions.map((_, j) => regions.rows.reduce((a, r) => a + r.views[j], 0) || 1);
    const columnMax = regions.regions.map((_, j) => Math.max(...regions.rows.map((r) => r.views[j] / columnTotals[j])));
    const leaders = regions.regions.map((region, j) => ({
        region,
        project: [...regions.rows].sort((a, b) => b.views[j] - a.views[j])[0],
    }));
    const rows = regions.rows.slice(0, 12);

    return (
        <Panel className="mt" title="Projects by region" flush spot="website_regions"
            sub="Views of each project's page by where the visitor was. Shading is each region's own share, so its favourites stand out."
            tools={<Segmented value={mode} onChange={setMode} aria-label="Show" options={[{ value: "share", label: "Share of region" }, { value: "views", label: "Views" }]} />}>
            <div className="pr-leaders">
                {leaders.map((l) => (
                    <div key={l.region} className="pr-leader">
                        <div className="muted pr-leader-region">{l.region}</div>
                        <div className="pr-leader-project trunc">{l.project.title}</div>
                    </div>
                ))}
            </div>
            <div className="tbl-wrap">
                <table className="tbl pr-table">
                    <thead>
                        <tr>
                            <th>Project</th>
                            {regions.regions.map((r) => <th key={r} className="num">{r}</th>)}
                            <th className="num">All views</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((row) => (
                            <tr key={row.path}>
                                <td>
                                    <div className="trunc pr-title">{row.title}</div>
                                    <div className="muted mono analytics-path trunc">{row.path}</div>
                                </td>
                                {row.views.map((v, j) => {
                                    const share = v / columnTotals[j];
                                    const strength = share / columnMax[j];
                                    return (
                                        <td key={j} className="num mono pr-cell" title={`${fmtNumber(v)} views · ${(share * 100).toFixed(1)}% of ${regions.regions[j]}'s project views`}
                                            style={{ background: `color-mix(in srgb, var(--ink) ${Math.round(strength * 24)}%, transparent)`, fontWeight: strength > 0.8 ? 700 : 400 }}>
                                            {mode === "views" ? fmtNumber(v) : `${(share * 100).toFixed(1)}%`}
                                        </td>
                                    );
                                })}
                                <td className="num mono">{fmtNumber(row.total)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </Panel>
    );
}
