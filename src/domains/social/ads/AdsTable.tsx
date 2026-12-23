import { useRef, useState } from "react";
import { Link } from "react-router";
import Pager from "@/shared/components/Data-Tables/Pager";
import Panel from "@/shared/components/Data/Panel";
import { rowProps } from "@/shared/utils/protonSpot";
import { ChipGroup, SearchInput } from "@/shared/components/Forms/Filters";
import Select from "@/shared/components/Forms/Select";
import { fmtNumber } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import { PlatformName, Where } from "../PlatformLogo";
import { AD_STATUS, fmtAdMoney, GOAL, resultOf, type AdGoal, type AdRow, type AdStatus } from "./adsApi";

type Props = {
    rows: AdRow[];
    goal: AdGoal | "all";
    status: AdStatus | "all";
    search: string;
    onGoal: (goal: AdGoal | "all") => void;
    onStatus: (status: AdStatus | "all") => void;
    onSearch: (search: string) => void;
};

const STATUS_OPTIONS = [
    { value: "all" as const, label: "Every status" },
    ...(Object.keys(AD_STATUS) as AdStatus[]).map((s) => ({ value: s, label: AD_STATUS[s].label })),
];

/** Campaigns shown on one page of the table. */
export const ADS_PAGE_SIZE = 20;

/** Every campaign with what it spent and brought in the period. The API filters them; a click opens one. */
export default function AdsTable({ rows, goal, status, search, onGoal, onStatus, onSearch }: Props) {
    const filtered = goal !== "all" || status !== "all" || search.trim() !== "";
    const top = useRef<HTMLDivElement>(null);
    const [page, setPage] = useState(1);
    // a new choice of filters starts again on the first page
    const filters = `${goal}|${status}|${search}`;
    const [seenFilters, setSeenFilters] = useState(filters);
    if (filters !== seenFilters) {
        setSeenFilters(filters);
        setPage(1);
    }
    // never past the last page when the list gets shorter
    const shown = Math.min(page, Math.max(1, Math.ceil(rows.length / ADS_PAGE_SIZE)));
    return (
        <Panel spot="ads_campaigns" title="Campaigns" sub="Every boost made here and every campaign made in Ads Manager, with what each spent and brought in this period. Reach adds up each day's, so someone shown an ad on two days counts twice.">
            <div className="filters" ref={top}>
                <SearchInput value={search} onChange={onSearch} placeholder="Search the names" width={220} aria-label="Search the campaigns' names" />
                <ChipGroup value={goal} onChange={onGoal} aria-label="Goal"
                    options={[{ value: "all", label: "Every goal" }, ...(Object.keys(GOAL) as AdGoal[]).map((g) => ({ value: g, label: GOAL[g].label }))]} />
                <div style={{ width: 160 }}>
                    <Select className="select sm" value={status} options={STATUS_OPTIONS} onChange={onStatus} aria-label="Status" />
                </div>
            </div>
            {rows.length === 0 ? (
                <p className="muted">{filtered ? "No campaign matches." : "No ads yet. Boost a published post from its page."}</p>
            ) : (
                <div className="tbl-wrap">
                    <table className="tbl tbl-min">
                        <thead>
                            <tr>
                                <th>Campaign</th><th>Where</th><th>Goal</th><th>Status</th>
                                <th className="r">Spend</th><th className="r">Results</th><th className="r" title="Each day's reach added up, so someone shown an ad on two days counts twice.">Daily reach, added up</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.slice((shown - 1) * ADS_PAGE_SIZE, shown * ADS_PAGE_SIZE).map((row) => <Row key={row.id} row={row} />)}
                        </tbody>
                    </table>
                    <Pager page={shown} pageSize={ADS_PAGE_SIZE} total={rows.length} onPage={setPage} anchor={top} />
                </div>
            )}
        </Panel>
    );
}

function Row({ row }: { row: AdRow }) {
    const status = AD_STATUS[row.status];
    return (
        <tr {...rowProps("social_ad", row.id)}>
            <td>
                <Link className="link" to={`/social/ads/${row.id}`}>{row.name}</Link>
                {!row.fromHourline && <div className="muted">Made in Ads Manager</div>}
            </td>
            <td className="nowrap"><AdWhere row={row} /></td>
            <td className="nowrap">{GOAL[row.goal].label}</td>
            <td className="nowrap"><span className={status.badge}><Icon name={status.icon} />{status.label}</span></td>
            <td className="r nowrap">{fmtAdMoney(row.spend, row.currency)}</td>
            {/* a Seen campaign's result is its reach, which has a column of its own */}
            <td className="r nowrap">{row.goal === "seen" ? <span className="muted" title="Its result is its reach">–</span>
                : <>{fmtNumber(resultOf(row))} <span className="muted">{GOAL[row.goal].result.toLowerCase()}</span></>}</td>
            <td className="r">{fmtNumber(row.reach)}</td>
        </tr>
    );
}

/** The post's place it boosts, or the platforms it shows on for a campaign that boosts none. */
export function AdWhere({ row }: { row: Pick<AdRow, "platform" | "placement" | "facebook" | "instagram"> }) {
    if (row.platform && row.placement) return <Where platform={row.platform} placement={row.placement} />;
    return (
        <span className="row" style={{ gap: 8 }}>
            {row.facebook && <PlatformName platform="facebook" />}
            {row.instagram && <PlatformName platform="instagram" />}
        </span>
    );
}
