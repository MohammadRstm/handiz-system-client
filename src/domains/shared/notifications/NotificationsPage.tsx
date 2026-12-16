import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { http } from "@/api/http";
import type { Paged } from "@/api/types";
import { useUnreadBadges } from "@/app/shell/shellQueries";
import Empty from "@/shared/components/Feedback/Empty";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { Segmented } from "@/shared/components/Forms/Filters";
import { dayKey, relDay } from "@/shared/format/time";
import NotificationItem from "./NotificationItem";
import { describe, type Notification } from "./notificationWords";
import { useMarkRead, useNotificationPages } from "./notificationsApi";
import { useOpenNotification, useReader } from "./useNotificationLinks";
import { loadFailed } from "@/api/queryState";

/** How far back a notification opened through its link is looked for (the API checks Proton's within the same). */
const RECENT = 100;

/**
 * One notification opened through the page's link (?open=<id>), as Proton opens it: what clicking it would open, when
 * the reader may; otherwise the page stays. Marking it read is left to the person or to Proton's own card.
 */
function useOpenFromLink() {
    const [params, setParams] = useSearchParams();
    const reader = useReader();
    const open = useOpenNotification();
    const asked = Number(params.get("open"));
    const handled = useRef<number | null>(null);

    useEffect(() => {
        if (!Number.isInteger(asked) || asked <= 0 || handled.current === asked) return;
        handled.current = asked;
        const rest = new URLSearchParams(params);
        rest.delete("open");
        setParams(rest, { replace: true });
        void http.get<Paged<Notification>>("/notifications", { params: { page: 1, pageSize: RECENT } })
            .then((r) => r.data.items.find((n) => n.id === asked))
            .then((note) => (note ? open(describe(note, reader)) : undefined))
            .catch(() => undefined);
    }, [asked, params, setParams, reader, open]);
}

/** Everything the bell has said, by day (the prototype's P.Notifications). */
export default function NotificationsPage() {
    useOpenFromLink();
    const [tab, setTab] = useState<"all" | "unread">("all");
    const pages = useNotificationPages(tab === "unread");
    const everything = useNotificationPages(false);
    const markRead = useMarkRead();
    const unread = useUnreadBadges().notifications;
    const list = pages.data?.pages.flatMap((p) => p.items) ?? [];
    const total = everything.data?.pages[0]?.totalCount ?? 0;

    const groups: { key: string; items: Notification[] }[] = [];
    for (const n of list) {
        const key = dayKey(n.createdAt);
        const last = groups[groups.length - 1];
        if (last?.key === key) last.items.push(n);
        else groups.push({ key, items: [n] });
    }

    return (
        <div className="page page-reading">
            <div className="page-head">
                <div>
                    <h1 className="page-title">Notifications</h1>
                    <div className="page-sub">{unread} unread of {total}</div>
                </div>
                <div className="page-actions">
                    <Segmented aria-label="Show" value={tab} onChange={setTab} options={[{ value: "all", label: "All" }, { value: "unread", label: "Unread" }]} />
                    <button className="btn" disabled={markRead.isPending || unread === 0} onClick={() => markRead.mutate("all")}>Mark all read</button>
                </div>
            </div>
            <div className="panel">
                <div className="panel-body" style={{ paddingTop: 4 }}>
                    {loadFailed(pages) ? <div className="mt-s"><LoadError error={pages.error} retry={() => pages.refetch()} what="your notifications" /></div>
                        : !pages.data ? <div className="mt-s"><SkeletonLines lines={8} /></div> : (
                            <>
                                {groups.map((g) => (
                                    <div key={g.key} className="notif-stack">
                                        <div className="feed-day">{relDay(g.key)}</div>
                                        {g.items.map((n) => <NotificationItem key={n.id} note={n} />)}
                                    </div>
                                ))}
                                {list.length === 0 && <Empty art="done" title="Nothing here" text="Unread notifications will appear here." />}
                                {pages.hasNextPage && (
                                    <div className="mt-s" style={{ textAlign: "center" }}>
                                        <button className="btn btn-sm btn-quiet" disabled={pages.isFetchingNextPage} onClick={() => pages.fetchNextPage()}>
                                            {pages.isFetchingNextPage ? "Loading…" : "Show older notifications"}
                                        </button>
                                    </div>
                                )}
                            </>
                        )}
                </div>
            </div>
        </div>
    );
}
