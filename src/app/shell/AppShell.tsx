import { Suspense, useEffect, useState } from "react";
import { ErrorBoundary } from "react-error-boundary";
import { Outlet, useLocation } from "react-router";
import ContactHost from "@/app/contact/ContactHost";
import { sendFromStaff } from "@/app/contact/contactApi";
import CrashScreen from "@/app/pages/CrashScreen";
import Skeleton, { SkeletonKpis, SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { cx } from "@/shared/utils/cx";
import { LogWorkHost } from "@/domains/design/work/LogWorkHost";
import InstallBanner from "@/app/pwa/InstallBanner";
import InstallSteps from "@/app/pwa/InstallSteps";
import OfflineBanner from "@/app/pwa/OfflineBanner";
import PushBanner from "@/app/pwa/PushBanner";
import { useAppBadge, usePushSync } from "@/app/pwa/push";
import { useCurrentUser } from "@/app/session/useSession";
import UpdateBanner from "@/app/pwa/UpdateBanner";
import BottomNav from "./BottomNav";
import SearchPalette from "./SearchPalette";
import Sidebar from "./Sidebar";
import TopBar from "./TopBar";
import { formatsRemembered, useCompanySettings, useUnreadBadges } from "./shellQueries";
import { useArea } from "./useArea";

const SIDE_KEY = "hourline.sidebar";

/** Whether this browser was left with the sidebar hidden (wider screens only: a phone opens it as a drawer). */
function readSideHidden() {
    try {
        return localStorage.getItem(SIDE_KEY) === "hidden";
    } catch {
        return false;
    }
}

/** A page's shape while its code loads, the first time it is opened. */
function PageLoading() {
    return (
        <div className="page" aria-busy="true">
            <div className="page-head">
                <div>
                    <Skeleton width={220} height={22} />
                    <Skeleton width={340} height={11} style={{ marginTop: 10 }} />
                </div>
            </div>
            <SkeletonKpis count={4} />
            <div className="panel mt"><div className="panel-body"><SkeletonLines lines={6} /></div></div>
        </div>
    );
}

/** The signed-in frame: sidebar, top bar and the page (the prototype's .app grid). */
export default function AppShell() {
    const location = useLocation();
    // The phone menu stays open only on the page it was opened on: moving to another page closes it.
    const [navOpenOn, setNavOpenOn] = useState<string | null>(null);
    const navOpen = navOpenOn === location.pathname;
    const setNavOpen = (open: boolean) => setNavOpenOn(open ? location.pathname : null);
    const [sideHidden, setSideHidden] = useState(readSideHidden);
    const [palette, setPalette] = useState(false);
    const area = useArea();
    const company = useCompanySettings();
    // times and weeks follow the company's settings, so the page waits for them unless the last visit here saw them
    // (a failure falls back to defaults); its own code and data load meanwhile
    const formatsKnown = formatsRemembered || !!company.data || company.isError;
    const me = useCurrentUser();
    const badges = useUnreadBadges();
    usePushSync(me.id);
    useAppBadge(badges.notificationsLoaded && badges.messages ? badges.notifications + badges.messages.unread : null);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
                e.preventDefault();
                setPalette(true);
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, []);

    // The menu button opens the drawer on a phone, and hides or shows the sidebar on a wider screen.
    function toggleMenu() {
        if (window.matchMedia?.("(max-width: 820px)").matches) {
            setNavOpen(!navOpen);
            return;
        }
        const next = !sideHidden;
        setSideHidden(next);
        try {
            localStorage.setItem(SIDE_KEY, next ? "hidden" : "shown");
        } catch {
            // private window: this session only
        }
    }

    // Only a new page scrolls to the top: a query change (?tab=, ?entry=) is the same page.
    useEffect(() => {
        window.scrollTo(0, 0);
    }, [location.pathname]);

    return (
        <div className={cx("app", navOpen && "nav-open", sideHidden && "side-hidden")}>
            <div className="scrim-nav" onClick={() => setNavOpen(false)} />
            <Sidebar area={area} />
            <div className="main">
                <TopBar area={area} onMenu={toggleMenu} sideShown={!sideHidden} onSearch={() => setPalette(true)} />
                <OfflineBanner />
                <UpdateBanner />
                <InstallBanner />
                <PushBanner />
                {/* a page that fails keeps the shell around it, and moving to another page clears it */}
                <ErrorBoundary FallbackComponent={CrashScreen} resetKeys={[location.pathname]}>
                    <Suspense fallback={<PageLoading />}>
                        {formatsKnown ? <Outlet /> : <PageLoading />}
                    </Suspense>
                </ErrorBoundary>
                {/* phones: the bar and the room it takes under the page */}
                <BottomNav area={area} onSearch={() => setPalette(true)} />
            </div>
            {palette && <SearchPalette area={area} onClose={() => setPalette(false)} />}
            <LogWorkHost />
            <ContactHost send={sendFromStaff} proton />
            <InstallSteps />
        </div>
    );
}
