import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { Navigate, useNavigate } from "react-router";
import { http } from "@/api/http";
import { loadFailed } from "@/api/queryState";
import type { Schemas } from "@/api/types";
import { P } from "@/app/permissions/codes";
import { usePermissions } from "@/app/permissions/usePermissions";
import { AREAS, hasSeveralAreas } from "@/app/routing/areas";
import { domainHome, homePath, leadsHome, socialHome, talentHome, websiteHome } from "@/app/routing/home";
import { companyNav } from "@/app/routing/routeTable";
import { fullName, useCurrentUser, useSession } from "@/app/session/useSession";
import { assistantPath, useProtonShared } from "@/domains/shared/proton/protonContext";
import { ATTENTION_OPENER } from "@/domains/shared/proton/ProtonWelcome";
import { moodOf } from "@/domains/shared/proton/blob/protonMood";
import { useProtonUsage } from "@/domains/shared/proton/protonApi";
import { openProton, orbSignalAt, useProton, voiceAt } from "@/domains/shared/proton/protonStore";
import { useVoice, voiceActive } from "@/domains/shared/proton/protonVoice";
import { useHeyProton, type HeyProtonStatus } from "@/domains/shared/proton/wake/useHeyProton";
import OrbFigure from "@/domains/shared/proton/orb/OrbFigure";
import BrandBackdrop from "@/shared/components/Identity/BrandBackdrop";
import { COMPANY_MARK, COMPANY_MARK_BOX } from "@/shared/components/Identity/companyMark";
import { useBrandPictures } from "@/shared/components/Identity/useBranding";
import { useAppName } from "@/shared/brand";
import ThemeToggle from "@/shared/components/Buttons/ThemeToggle";
import Skeleton from "@/shared/components/Feedback/Skeleton";
import Avatar from "@/shared/components/Identity/Avatar";
import Logo from "@/shared/components/Identity/Logo";
import { money } from "@/shared/format/money";
import { companyToday } from "@/shared/format/time";
import { useIsPhone } from "@/shared/hooks/useIsPhone";
import Icon from "@/shared/icons/Icon";
import type { IconName } from "@/shared/icons/icons";
import { cx } from "@/shared/utils/cx";
import BottomNav from "./BottomNav";
import { myProfilePath } from "./profilePath";
import SearchPalette from "./SearchPalette";
import { useCompanySettings } from "./shellQueries";
import { useArea } from "./useArea";

type Overview = Schemas["CompanyOverviewResponse"];

/** The part of the day in the company's greeting, as in the Demo System design: no full stop, just the first name. */
function greeting(firstName: string, now: Date) {
    const hour = now.getHours();
    const part = hour >= 5 && hour < 12 ? "Good morning" : hour >= 12 && hour < 18 ? "Good afternoon" : "Good evening";
    return `${part}, ${firstName}`;
}

/**
 * Where someone who can reach several areas starts, laid out as the Demo System design's home: a menu on the left
 * (the areas, Messages, Notifications and Settings, then the services, then the person), and a greeting and Proton's
 * question box in the middle with a card for each place they may open. Each card and menu item shows only to whoever
 * may open it.
 */
export default function CompanyLauncher() {
    const navigate = useNavigate();
    const permissions = usePermissions();
    const companyPages = companyNav(permissions);
    const user = useCurrentUser();
    const { signOut } = useSession();
    const company = useCompanySettings();
    const appName = useAppName();
    const area = useArea();
    const proton = useProtonShared();
    const canAsk = proton != null && permissions.has(P.PROTON_USE);
    const phone = useIsPhone();
    const [searching, setSearching] = useState(false);
    const today = companyToday();
    const overview = useQuery({
        queryKey: ["company", "overview", `${today.slice(0, 7)}-01`, today],
        queryFn: async () => (await http.get<Overview>("/company/overview", { params: { from: `${today.slice(0, 7)}-01`, to: today } })).data,
        enabled: permissions.has(P.COMPANY_VIEW),
    });

    if (!hasSeveralAreas(permissions)) return <Navigate to={homePath(permissions)} replace />;

    const profile = myProfilePath(permissions, area, user.id);
    // the company's Settings for whoever sees the company, otherwise their first business's (the theme is in both)
    const settings = permissions.has(P.COMPANY_VIEW) ? "/company/settings" : `/${permissions.visibleDomains[0] ?? "design"}/settings`;
    const companyPath = permissions.has(P.COMPANY_VIEW) ? "/company/overview" : companyPages[0] ? `/company/${companyPages[0].path}` : null;

    /** A new chat on the Proton page, where Proton first asks whether to go through what needs attention. */
    function openProtonChat() {
        if (!proton) return;
        proton.conversation.startOver();
        navigate(`${assistantPath("company")}?${ATTENTION_OPENER}`);
    }

    /** "Hey Proton": a new voice chat, shown in the panel at the edge as a voice chat always is. */
    function callProton() {
        if (!proton) return;
        proton.conversation.startOver();
        openProton();
        void proton.conversation.talk();
    }

    const services = [
        permissions.hasWebsiteArea && { key: "website", area: AREAS.website, path: websiteHome(permissions) },
        permissions.hasSocialArea && { key: "social", area: AREAS.social, path: socialHome(permissions) },
        permissions.hasLeadsArea && { key: "leads", area: AREAS.leads, path: leadsHome(permissions) },
        permissions.hasTalentArea && { key: "talent", area: AREAS.talent, path: talentHome(permissions) },
    ].filter((s) => s !== false);

    return (
        <>
        <div className="home3">
            <Backdrop />
            {/* a phone has the bottom bar instead */}
            {!phone && <div className="home3-side">
            <nav className="home3-nav" aria-label="Main">
                <div className="home3-brand">
                    <Logo size={30} />
                    <span className="home3-brand-name">{company.data?.name ?? appName}</span>
                </div>
                <div className="home3-links">
                    <NavLink icon="home" label="Home" active onClick={() => navigate("/company")} />
                    {permissions.visibleDomains.map((domain) => (
                        <NavLink key={domain} icon={AREAS[domain].icon} label={AREAS[domain].label} onClick={() => navigate(domainHome(permissions, domain))} />
                    ))}
                    {companyPath && <NavLink icon="chartTile" label={permissions.has(P.COMPANY_VIEW) ? "Company overview" : "Company"} onClick={() => navigate(companyPath)} />}
                    <NavLink icon="chat" label="Messages" onClick={() => navigate("/company/messages")} />
                    <NavLink icon="bell" label="Notifications" onClick={() => navigate("/company/notifications")} />
                    <NavLink icon="settings" label="Settings" onClick={() => navigate(settings)} />
                </div>
                {services.length > 0 && (
                    <div className="home3-links">
                        <div className="home3-links-head">Services</div>
                        {services.map((s) => <NavLink key={s.key} label={s.area.label} onClick={() => navigate(s.path)} />)}
                    </div>
                )}
                <div className="home3-me">
                    <button type="button" className="home3-me-row" disabled={!profile} onClick={() => profile && navigate(profile)}
                        aria-label="Open your profile" title="Open your profile">
                        <Avatar person={{ name: fullName(user), photoFileId: user.photoFileId }} size={34} />
                        <span className="home3-me-text">
                            <span className="home3-me-name trunc">{fullName(user)}</span>
                            <span className="home3-me-mail trunc">{user.email}</span>
                        </span>
                    </button>
                    <div className="row" style={{ gap: 6 }}>
                        <button type="button" className="home3-signout grow" onClick={() => signOut()}>Sign out</button>
                        <ThemeToggle />
                    </div>
                </div>
            </nav>
            </div>}

            <main className="home3-main">
                <div className="home3-col">
                    <div className="home3-hello-row">
                        {canAsk && (
                            <button type="button" className="home3-orb" onClick={openProtonChat} aria-label="Talk to Proton" title="Talk to Proton">
                                <LiveOrb />
                            </button>
                        )}
                        <h1 className="home3-hello">{greeting(user.firstName, new Date())}</h1>
                    </div>

                    {canAsk && (
                        <button type="button" className="home3-ask" onClick={openProtonChat} aria-label="Talk to Proton">
                            <span className="home3-ask-text">What would you like to manage?</span>
                            <span className="home3-ask-tools">
                                <span className="home3-ask-tool"><Icon name="mic" /></span>
                                <span className="grow" />
                                <span className="home3-send"><Icon name="arrowUp" /></span>
                            </span>
                        </button>
                    )}

                    {canAsk && <HeyProton firstName={user.firstName} onCall={callProton} />}

                    <section className="home3-quick" aria-label="Domains">
                        <h2 className="home3-kicker">Domains</h2>
                        <div className="home3-grid">
                            {permissions.visibleDomains.map((domain) => {
                                const figures = overview.data?.domains.find((d) => d.domain === domain);
                                const meta = permissions.has(P.COMPANY_VIEW)
                                    ? figures
                                        ? `${figures.activeProjects} project${figures.activeProjects === 1 ? "" : "s"} · ${figures.people} ${figures.people === 1 ? "person" : "people"}`
                                        : <Skeleton width={120} height={10} />
                                    : null;
                                return (
                                    <QuickCard key={domain} icon={AREAS[domain].icon} name={AREAS[domain].label}
                                        sub={meta ? <>{AREAS[domain].tagline} · {meta}</> : AREAS[domain].tagline}
                                        onClick={() => navigate(domainHome(permissions, domain))} />
                                );
                            })}
                            {companyPath && (
                                <QuickCard glow icon="chartTile" name={permissions.has(P.COMPANY_VIEW) ? "Company overview" : "Company"}
                                    sub={permissions.has(P.COMPANY_VIEW)
                                        ? <>What the company keeps · {overview.data
                                            ? `Net profit this month ${money.short(overview.data.netProfit)}`
                                            : loadFailed(overview) ? "figures unavailable right now" : <Skeleton width={110} height={10} />}</>
                                        : companyPages.map((c) => c.label).join(" · ")}
                                    onClick={() => navigate(companyPath)} />
                            )}
                        </div>
                    </section>

                    {services.length > 0 && (
                        <section className="home3-quick" aria-label="Services">
                            <h2 className="home3-kicker">Services</h2>
                            <div className="home3-grid">
                                {services.map((s) => (
                                    <QuickCard key={s.key} className={`svc svc-${s.key}`} icon={s.area.icon} name={s.area.label} sub={s.area.tagline}
                                        onClick={() => navigate(s.path)} />
                                ))}
                            </div>
                        </section>
                    )}
                </div>
            </main>

        </div>
        <BottomNav area={area} onSearch={() => setSearching(true)} />
        {searching && <SearchPalette area={area} onClose={() => setSearching(false)} />}
        </>
    );
}

function NavLink({ icon, label, active, onClick }: { icon?: IconName; label: string; active?: boolean; onClick: () => void }) {
    return (
        <button type="button" className={cx("home3-link", active && "on")} aria-current={active ? "page" : undefined} onClick={onClick}>
            {icon && <Icon name={icon} />}{label}
        </button>
    );
}

function QuickCard({ icon, name, sub, glow, className, onClick }: {
    icon: IconName; name: string; sub: ReactNode; glow?: boolean; className?: string; onClick: () => void;
}) {
    return (
        <button type="button" className={cx("home3-card", glow && "glow", className)} onClick={onClick}>
            <span className="home3-card-ic"><Icon name={icon} /></span>
            <span className="home3-card-body">
                <span className="home3-card-name">{name}</span>
                <span className="home3-card-sub">{sub}</span>
            </span>
        </button>
    );
}

/** The time the orb's mood is worked out at, moving on each second (a reply's talking, an error shown, run out). */
function useSecondClock(): number {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const id = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(id);
    }, []);
    return now;
}

/** Proton's orb beside the greeting, moving as the one at the edge does: listening, thinking and talking with it. */
function LiveOrb() {
    const now = useSecondClock();
    const proton = useProton();
    const voice = useVoice();
    const usage = useProtonUsage().data;
    const mood = moodOf({
        available: usage?.available ?? true,
        askedAt: proton.askedAt,
        talkingUntil: voice.status === "speaking" ? Number.MAX_SAFE_INTEGER : proton.talkingUntil,
        errorUntil: proton.errorUntil,
        happyUntil: proton.happyUntil,
        cardOpen: false,
        composing: voiceActive(voice.status),
    }, Math.max(now, proton.askedAt ?? 0));
    return <OrbFigure mood={mood} signalAt={orbSignalAt} voiceAt={voiceAt} still={false} />;
}

const HEY_PROTON_WORDS: Record<HeyProtonStatus, string> = {
    off: "Say \u201cHey Proton\u201d to talk",
    loading: "Getting ready to listen\u2026",
    listening: "Listening for \u201cHey Proton\u201d",
    paused: "Proton is on the line",
    "needs-click": "Click anywhere to start listening",
    blocked: "The microphone is blocked for this site",
    failed: "Couldn't start listening",
};

/**
 * The "Hey Proton" switch and what it is doing. Off until the person turns it on (the browser asks for the
 * microphone then); while it is on, a dot shows the microphone is being heard, on this device only.
 */
function HeyProton({ firstName, onCall }: { firstName: string; onCall: () => void }) {
    const usage = useProtonUsage().data;
    const hey = useHeyProton(onCall,
        `${firstName} just said "Hey Proton" on the home screen to call you. Greet them by name in a few words and ask what they need.`);
    if (!usage?.voiceAvailable) return null;
    return (
        <div className={cx("home3-hey", hey.status)}>
            <span className="home3-hey-dot" aria-hidden="true" />
            <span className="home3-hey-text" role="status">{HEY_PROTON_WORDS[hey.status]}</span>
            <button type="button" className="home3-hey-switch" role="switch" aria-checked={hey.on}
                aria-label="Listen for Hey Proton" onClick={() => hey.turn(!hey.on)}>
                <span className="home3-hey-knob" />
            </button>
        </div>
    );
}

/**
 * The company's mark and name behind the home screen, as on its logo, tinted with the accent green, and half of the
 * mark coming in from each side, fading out towards the middle. A company with its own background mark (Settings →
 * Branding) has only that, faint in the middle. Decoration only.
 */
function Backdrop() {
    const appName = useAppName();
    const ownMark = useBrandPictures().mark;
    if (ownMark) return <BrandBackdrop src={ownMark} />;
    const mark = (className: string) => <svg viewBox={COMPANY_MARK_BOX} className={className}><path d={COMPANY_MARK} /></svg>;
    return (
        <div className="launch-backdrop" aria-hidden="true">
            <div className="launch-backdrop-center">
                {mark("launch-backdrop-mark")}
                <div className="launch-backdrop-name">{appName.toUpperCase()}</div>
            </div>
            {mark("launch-ring left")}
            {mark("launch-ring right")}
        </div>
    );
}
