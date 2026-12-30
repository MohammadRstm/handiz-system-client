import { useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { loadFailed } from "@/api/queryState";
import SampleData from "@/demo/SampleData";
import Pager from "@/shared/components/Data-Tables/Pager";
import { KpiStrip } from "@/shared/components/Data/Kpi";
import Panel, { PageHead } from "@/shared/components/Data/Panel";
import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { toast } from "@/shared/components/Feedback/toast";
import Modal from "@/shared/components/Overlays/Modal";
import { fmtDateY, fmtNumber, fmtTime } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import { clickable } from "@/shared/utils/clickable";
import { rowProps } from "@/shared/utils/protonSpot";
import {
    BLOCKER, SEARCH_STATUS, STOP_REASON, isRunning, usd, useCancelSearch, useSearch, useSearchEstimate, useSearches, useStartSearch,
    type Search,
} from "../leadSearchApi";

const PAGE_SIZE = 20;

const when = (at: string) => `${fmtDateY(at)}, ${fmtTime(at)}`;

/**
 * Lead Search's Searches page (lead_search:view): the searches and deeper looks, newest first, what each found and
 * spent, and what the month has spent against its cap. A running one is read again until it ends. With lead_search:run
 * a search is started after reading its estimate, and a running one can be cancelled.
 */
export default function SearchesPage() {
    const [page, setPage] = useState(1);
    const [starting, setStarting] = useState(false);
    const [open, setOpen] = useState<number | null>(null);
    const top = useRef<HTMLDivElement>(null);
    const query = useSearches(page, PAGE_SIZE);
    const data = query.data;
    // links open a search's window (?search=<id>) or the start window (?start=1, for those who may run searches): the
    // start window only shows the estimate, and its own Start button spends
    const [params, setParams] = useSearchParams();
    const linkedSearch = Number(params.get("search"));
    const linkedOpen = Number.isInteger(linkedSearch) && linkedSearch > 0 ? linkedSearch : null;
    const linkedStart = params.get("start") === "1" && data?.canRun === true;
    const clearLinks = () => {
        if (params.has("search") || params.has("start")) {
            params.delete("search");
            params.delete("start");
            setParams(params, { replace: true });
        }
    };
    const running = data?.items.find(isRunning);

    return (
        <div className="page">
            <PageHead title={<>Searches<SampleData /></>}
                sub="A search runs every active objective, then checks the best pages it finds. Searches and deeper looks pay outside providers, within the caps."
                actions={data?.canRun && (
                    <button type="button" className="btn btn-primary" onClick={() => setStarting(true)}><Icon name="search" />Start a search</button>
                )} />

            {loadFailed(query) ? <LoadError error={query.error} retry={() => query.refetch()} what="the searches" /> : (
                <>
                    <KpiStrip spot="searches_figures" loading={!data} items={data ? [
                        { key: "spent", label: "Spent this month", value: usd(data.month.spentUsd) },
                        { key: "cap", label: "Month's cap", value: usd(data.month.capUsd) },
                        { key: "left", label: "Left this month", value: usd(data.month.leftUsd) },
                    ] : []} />
                    {running && <Running search={running} canRun={data?.canRun ?? false} />}
                    <Panel title="All searches" className="mt" spot="searches_list">
                        <div ref={top} />
                        {!data ? <SkeletonLines lines={5} />
                            : data.items.length === 0 ? <p className="muted">No search has run yet.</p>
                                : (
                                    <div className="tbl-wrap" style={{ opacity: query.isPlaceholderData ? 0.6 : 1 }}>
                                        <table className="tbl tbl-min">
                                            <thead>
                                                <tr>
                                                    <th>Queued</th><th>What</th><th>Started by</th><th>Status</th>
                                                    <th className="r">Pages found</th><th className="r">Kept</th><th className="r">Checked</th><th className="r">Qualified</th><th className="r">Spent</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {data.items.map((s) => <Row key={s.id} search={s} onOpen={() => setOpen(s.id)} />)}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                        {data && <Pager page={page} pageSize={PAGE_SIZE} total={data.total} onPage={setPage} anchor={top} />}
                    </Panel>
                </>
            )}
            {(starting || linkedStart) && <StartSearch onClose={() => { setStarting(false); clearLinks(); }} />}
            {(open ?? linkedOpen) != null && <SearchWindow id={(open ?? linkedOpen)!} onClose={() => { setOpen(null); clearLinks(); }} />}
        </div>
    );
}

function Row({ search, onOpen }: { search: Search; onOpen: () => void }) {
    const status = SEARCH_STATUS[search.status];
    return (
        <tr className="click" {...clickable(onOpen)} {...rowProps("lead_search_run", search.id)}>
            <td className="nowrap">{when(search.queuedAt)}</td>
            <td className="nowrap">{search.kind === "search" ? "Search" : "Deeper look"}</td>
            <td className="nowrap">{search.startedBy?.name ?? "–"}</td>
            <td className="nowrap">
                <span className={status.badge} title={search.stopReason ? STOP_REASON[search.stopReason] : undefined}><Icon name={status.icon} />{status.label}</span>
                {search.stopReason && <span className="muted"> · stopped early</span>}
            </td>
            <td className="r">{fmtNumber(search.results)}</td>
            <td className="r">{fmtNumber(search.kept)}</td>
            <td className="r">{fmtNumber(search.checked)}</td>
            <td className="r">{fmtNumber(search.qualified)}</td>
            <td className="r nowrap">{usd(search.spentUsd)}</td>
        </tr>
    );
}

/** The search or deeper look that is queued or running: how far it has got, and cancelling it. */
function Running({ search, canRun }: { search: Search; canRun: boolean }) {
    const cancel = useCancelSearch();
    const what = search.kind === "search" ? "A search" : "A deeper look";
    return (
        <Panel className="mt" title={search.status === "queued" ? `${what} is queued` : `${what} is running`}
            sub={`Started by ${search.startedBy?.name ?? "someone"}, ${when(search.queuedAt)}. This page can be left: whoever started it is told when it ends.`}
            tools={canRun && !search.cancelRequested && (
                <button type="button" className="btn btn-sm" disabled={cancel.isPending}
                    onClick={() => cancel.mutate(search.id, { onSuccess: () => toast({ text: "It stops before its next step", icon: "checkCircle" }) })}>
                    Cancel it
                </button>
            )}>
            <dl className="sa-facts" style={{ flexWrap: "wrap" }}>
                <div><dt>Pages found</dt><dd>{fmtNumber(search.results)}</dd></div>
                <div><dt>Kept</dt><dd>{fmtNumber(search.kept)}</dd></div>
                <div><dt>Checked</dt><dd>{fmtNumber(search.checked)}</dd></div>
                <div><dt>Qualified</dt><dd>{fmtNumber(search.qualified)}</dd></div>
                <div><dt>Spent so far</dt><dd>{usd(search.spentUsd)} of at most {usd(search.capUsd)}</dd></div>
            </dl>
            {search.cancelRequested && <p className="muted">Cancelling: it stops before its next step.</p>}
            {cancel.error && <div className="err" role="alert"><Icon name="alert" /><ErrorMessage error={cancel.error} /></div>}
        </Panel>
    );
}

/** One search or deeper look: its counts, and what it spent with each provider. */
function SearchWindow({ id, onClose }: { id: number; onClose: () => void }) {
    const query = useSearch(id);
    const detail = query.data;
    const run = detail?.run;
    return (
        <Modal size="md" title={run ? (run.kind === "search" ? "Search" : "Deeper look") : "Search"} onClose={onClose}
            sub={run ? `Queued ${when(run.queuedAt)}${run.startedBy ? ` by ${run.startedBy.name}` : ""}` : undefined}
            foot={<button type="button" className="btn" onClick={onClose}>Close</button>}>
            {!detail || !run ? (query.isError ? <LoadError error={query.error} retry={() => query.refetch()} what="the search" /> : <SkeletonLines lines={6} />) : (
                <>
                    <p><span className={SEARCH_STATUS[run.status].badge}><Icon name={SEARCH_STATUS[run.status].icon} />{SEARCH_STATUS[run.status].label}</span>
                        {run.stopReason && <> {STOP_REASON[run.stopReason]}</>}
                    </p>
                    <dl className="stack" style={{ gap: 8 }}>
                        {run.kind === "deeper_look" && run.leadId != null && (
                            <div><dt className="muted">Lead</dt><dd><Link className="link" to={`/leads/leads/${run.leadId}`}>Open the lead</Link></dd></div>
                        )}
                        {run.kind === "search" && (
                            <div><dt className="muted">Objectives</dt><dd>{fmtNumber(run.objectives)}, of which {fmtNumber(run.approachA)} also searched by Claude</dd></div>
                        )}
                        <div><dt className="muted">Pages</dt><dd>{fmtNumber(run.results)} found, {fmtNumber(run.kept)} kept, {fmtNumber(run.checked)} checked, {fmtNumber(run.qualified)} qualified</dd></div>
                        <div><dt className="muted">Spent</dt><dd>{usd(run.spentUsd)}: {usd(detail.exaUsd)} with Exa, {usd(detail.anthropicUsd)} with Anthropic</dd></div>
                        <div><dt className="muted">Expected</dt><dd>{usd(run.estimateUsd)}, at most {usd(run.capUsd)}</dd></div>
                        {run.startedAt && <div><dt className="muted">Started</dt><dd>{when(run.startedAt)}</dd></div>}
                        {run.finishedAt && <div><dt className="muted">Ended</dt><dd>{when(run.finishedAt)}</dd></div>}
                    </dl>
                </>
            )}
        </Modal>
    );
}

/** What a search would do and cost now, and what is left of the month, read before it is started. */
function StartSearch({ onClose }: { onClose: () => void }) {
    const estimate = useSearchEstimate(true);
    const start = useStartSearch();
    const e = estimate.data;
    return (
        <Modal size="md" title="Start a search" onClose={onClose}
            sub="It runs in the background, one at a time. You are told when it ends."
            foot={
                <>
                    <div className="grow">{start.error ? <span className="err" role="alert"><Icon name="alert" /><ErrorMessage error={start.error} /></span> : null}</div>
                    <button type="button" className="btn" onClick={onClose}>Cancel</button>
                    <button type="button" className="btn btn-primary" disabled={!e?.canStart || start.isPending}
                        onClick={() => start.mutate(undefined, { onSuccess: () => { toast({ text: "Search started", icon: "checkCircle" }); onClose(); } })}>
                        {e ? `Start, about ${usd(e.totalUsd)}` : "Start"}
                    </button>
                </>
            }>
            {loadFailed(estimate) ? <LoadError error={estimate.error} retry={() => estimate.refetch()} what="the estimate" />
                : !e ? <SkeletonLines lines={6} /> : (
                    <>
                        {!e.canStart && (
                            <div className="banner attn" role="alert">
                                <Icon name="alert" />
                                <div>{(e.blocker && BLOCKER[e.blocker]) ?? "It can't start now."}</div>
                            </div>
                        )}
                        <table className="tbl tbl-min mt-s">
                            <tbody>
                                <tr><td>{fmtNumber(e.exaSearches)} Exa searches, for {fmtNumber(e.objectives)} active objectives</td><td className="r nowrap">{usd(e.exaUsd)}</td></tr>
                                <tr><td>Sorting the pages they find</td><td className="r nowrap">{usd(e.triageUsd)}</td></tr>
                                <tr><td>Claude's own web search on {fmtNumber(e.approachA)} high-value objectives</td><td className="r nowrap">{usd(e.approachAUsd)}</td></tr>
                                <tr><td>Checking up to {fmtNumber(e.pagesToCheck)} pages</td><td className="r nowrap">{usd(e.checkUsd)}</td></tr>
                                <tr className="tfoot"><td><b>About</b></td><td className="r nowrap"><b>{usd(e.totalUsd)}</b></td></tr>
                            </tbody>
                        </table>
                        <p className="hint mt-s">
                            It may spend at most {usd(e.mostItCanSpendUsd)}: the search's cap of {usd(e.searchCapUsd)}, or what is left of the
                            month's when that is less. This month {usd(e.month.spentUsd)} of {usd(e.month.capUsd)} is spent, {usd(e.month.leftUsd)} left.
                        </p>
                    </>
                )}
        </Modal>
    );
}
