import { useState } from "react";
import { CompositionBar, RankBars } from "@/shared/components/Charts/Bars";
import LineChart from "@/shared/components/Charts/LineChart";
import StackedColumns from "@/shared/components/Charts/StackedColumns";
import Panel from "@/shared/components/Data/Panel";
import { Segmented } from "@/shared/components/Forms/Filters";
import { fmtDate, fmtNumber } from "@/shared/format/time";
import { PLATFORM_NAME } from "../posts/postRules";
import { PlatformName } from "../PlatformLogo";
import type { AccountAudience, Audience, AudienceKind, Discovery, Share } from "./analyticsApi";
import { AUDIENCE, contentTypeName, countryName, fmtFigure, fmtShare } from "./figures";

/**
 * Who are we reaching: where each account's audience is and how old, for followers, the people reached and the people
 * who engaged, and followers against everyone else. The shares are the API's, of the places the platform listed.
 */
export default function AudienceTab({ data }: { data: Audience }) {
    return (
        <div className="sa">
            {data.accounts.length === 0 && <Panel><p className="muted">No account is connected for this choice.</p></Panel>}
            {data.accounts.map((account) => <AccountBlock key={account.accountId} account={account} />)}
        </div>
    );
}

function AccountBlock({ account: a }: { account: AccountAudience }) {
    const [chosen, setChosen] = useState<AudienceKind>("followers");
    const group = a.groups.find((g) => g.audience === chosen) ?? a.groups[0];
    const name = PLATFORM_NAME[a.platform];
    return (
        <section className="sa-platform" role="group" aria-label={`${name} ${a.name}`}>
            <div className="sa-card-head">
                <strong><PlatformName platform={a.platform} size={18} /></strong>
                <span className="muted">{a.name}</span>
            </div>
            {!group ? <Panel><NoSnapshot account={a} /></Panel> : (
                <>
                    <div className="sa-bar">
                        {a.groups.length > 1
                            ? <Segmented value={group.audience} onChange={setChosen} aria-label={`Audience of ${a.name}`}
                                options={a.groups.map((g) => ({ value: g.audience, label: AUDIENCE[g.audience].label }))} />
                            : <strong>{AUDIENCE[group.audience].label}</strong>}
                        <span className="muted analytics-status">
                            {AUDIENCE[group.audience].hint} As of {fmtDate(a.snapshotDay!)}{a.nextSnapshotDay && `; read again from ${fmtDate(a.nextSnapshotDay)}`}.
                        </span>
                    </div>
                    <div className="sa-grid">
                        <Panel title="Where they are" sub={`${name} lists its top places, not everyone: each share is of the places listed.`}>
                            <Places title="Countries" parts={group.countries} nameOf={countryName} />
                            <Places title="Cities" parts={group.cities} nameOf={(key) => key} />
                            {group.countries.length === 0 && group.cities.length === 0 && <p className="muted">{name} gave no places for this audience.</p>}
                        </Panel>
                        <Panel title="Who they are" sub="Age bands, split into women and men as the platform reports them.">
                            {group.ages.length > 0 ? (
                                <>
                                    <StackedColumns height={190} title={`Ages of the ${AUDIENCE[group.audience].label.toLowerCase()} of ${a.name}`}
                                        series={[{ label: "Women", color: "var(--accent)" }, { label: "Men", color: "var(--done)" }, { label: "Not said", color: "var(--line-2)" }]}
                                        data={group.ages.map((b) => ({ label: b.band, tip: `${b.band} · ${fmtShare(b.share)}`, values: [b.women, b.men, b.unknown], total: b.women + b.men + b.unknown }))} />
                                    <ul className="sa-legend muted">
                                        <li><i style={{ background: "var(--accent)" }} />Women</li>
                                        <li><i style={{ background: "var(--done)" }} />Men</li>
                                        <li><i style={{ background: "var(--line-2)" }} />Not said</li>
                                    </ul>
                                </>
                            ) : <p className="muted">{name} gives no ages for this audience.</p>}
                        </Panel>
                    </div>
                </>
            )}
            {a.discovery && <DiscoveryPanel discovery={a.discovery} name={a.name} />}
        </section>
    );
}

/** Why there is no audience to show yet, in the API's own numbers. */
function NoSnapshot({ account: a }: { account: AccountAudience }) {
    if (a.followers != null && a.followers < a.followersNeeded) {
        return <p className="muted">{PLATFORM_NAME[a.platform]} describes an audience only from {fmtNumber(a.followersNeeded)} followers. This account has {fmtNumber(a.followers)}.</p>;
    }
    return <p className="muted">No snapshot of this audience has been taken yet. It is read once a week, with the daily reading.</p>;
}

function Places({ title, parts, nameOf }: { title: string; parts: Share[]; nameOf: (key: string) => string }) {
    if (parts.length === 0) return null;
    return (
        <div className="sa-compared" role="group" aria-label={title}>
            <div className="sa-compared-head">{title}</div>
            <RankBars unit="People" format={fmtNumber}
                items={parts.map((p) => ({
                    id: p.key, label: nameOf(p.key), value: p.value,
                    node: <span className="trunc">{nameOf(p.key)} <span className="muted">· {fmtShare(p.share)}</span></span>,
                }))} />
        </div>
    );
}

function DiscoveryPanel({ discovery: d, name }: { discovery: Discovery; name: string }) {
    const read = d.days.filter((day) => day.reachNonFollowers != null && day.reachFollowers != null);
    return (
        <Panel spot="social_discovery" title="Discovery" sub={`Followers against people who don't follow ${name}, over the ${d.daysRead === 1 ? "1 day" : `${d.daysRead} days`} read in this period.`}>
            <div className="sa-grid">
                <div>
                    <SplitFact label="Average daily reach" note="The average day: people overlap from one day to the next, so days are never added up." split={d.reach} />
                    <SplitFact label="Views" note="Added up over the days read." split={d.views} />
                    {read.length >= 2 && (
                        <LineChart height={150} title={`Reach of ${name} by day, followers and non-followers`} tickEvery={Math.max(1, Math.ceil(read.length / 5))}
                            series={[
                                { label: "Non-followers", area: true, points: read.map((day) => ({ y: day.reachNonFollowers!, label: fmtDate(day.day) })) },
                                { label: "Followers", dash: true, points: read.map((day) => ({ y: day.reachFollowers!, label: fmtDate(day.day) })) },
                            ]} />
                    )}
                </div>
                {d.viewsByType.length > 0 && (
                    <div role="group" aria-label="Views by kind of content">
                        <div className="sa-compared-head">Views by kind of content</div>
                        <RankBars unit="Views" format={fmtNumber}
                            items={d.viewsByType.map((p) => ({
                                id: p.key, label: contentTypeName(p.key), value: p.value,
                                node: <span className="trunc">{contentTypeName(p.key)} <span className="muted">· {fmtShare(p.share)}</span></span>,
                            }))} />
                    </div>
                )}
            </div>
        </Panel>
    );
}

/** Followers beside non-followers with the API's share; a side the platform didn't give is a dash, and then there is no bar. */
function SplitFact({ label, note, split }: { label: string; note: string; split: Discovery["reach"] }) {
    const both = split.followers != null && split.nonFollowers != null;
    return (
        <div className="sa-split" role="group" aria-label={label}>
            <div className="sa-compared-head" title={note}>{label}</div>
            {both && (
                <CompositionBar height={10} format={fmtNumber}
                    parts={[{ label: "Followers", value: split.followers!, color: "var(--done)" }, { label: "Non-followers", value: split.nonFollowers!, color: "var(--accent)" }]} />
            )}
            <p className="sa-split-line">
                <span><strong>{fmtFigure(split.followers)}</strong> followers</span>
                <span><strong>{fmtFigure(split.nonFollowers)}</strong> non-followers</span>
                {split.nonFollowerShare != null && <span className="muted">{fmtShare(split.nonFollowerShare)} were not followers</span>}
            </p>
        </div>
    );
}
