import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent, type ReactNode } from "react";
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
import { startersFor } from "@/domains/shared/proton/greeting";
import { useProtonChats } from "@/domains/shared/proton/protonApi";
import { assistantPath, useProtonShared } from "@/domains/shared/proton/protonContext";
import { useAppName } from "@/shared/brand";
import ThemeToggle from "@/shared/components/Buttons/ThemeToggle";
import Skeleton from "@/shared/components/Feedback/Skeleton";
import Avatar from "@/shared/components/Identity/Avatar";
import Logo from "@/shared/components/Identity/Logo";
import { money } from "@/shared/format/money";
import { companyToday } from "@/shared/format/time";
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
 * (the areas, Messages, Notifications and Settings, then the services, then the person), a greeting and Proton's
 * question box in the middle with a card for each place they may open, and their chats with Proton on the right. Each
 * card and menu item shows only to whoever may open it.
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

    /** A new chat with this question, read on the Proton page. */
    function ask(question: string) {
        if (!proton) return;
        proton.conversation.startOver();
        proton.conversation.question(question);
        navigate(assistantPath("company"));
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

            <main className="home3-main">
                <div className="home3-col">
                    <h1 className="home3-hello">{greeting(user.firstName, new Date())}</h1>

                    {canAsk && <AskBox onAsk={ask} onVoice={() => { proton.conversation.startOver(); navigate(assistantPath("company")); void proton.conversation.talk(); }} />}

                    <div className="home3-quick">
                        <span className="home3-kicker">QUICK START</span>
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
                            {services.map((s) => (
                                <QuickCard key={s.key} className={`svc svc-${s.key}`} icon={s.area.icon} name={s.area.label} sub={s.area.tagline}
                                    onClick={() => navigate(s.path)} />
                            ))}
                        </div>
                    </div>
                </div>
            </main>

            {canAsk && <ChatHistory onOpen={(id) => navigate(assistantPath("company", id))} onAsk={ask}
                onNew={() => { proton.conversation.startOver(); navigate(assistantPath("company")); }} />}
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

/** Proton's question box: a question starts a new chat on the Proton page. */
function AskBox({ onAsk, onVoice }: { onAsk: (question: string) => void; onVoice: () => void }) {
    const [text, setText] = useState("");
    const submit = (e: FormEvent) => {
        e.preventDefault();
        if (text.trim()) onAsk(text.trim());
    };
    return (
        <form className="home3-ask" onSubmit={submit}>
            <input aria-label="Ask Proton" placeholder="What would you like to manage?" value={text} onChange={(e) => setText(e.target.value)} />
            <div className="home3-ask-tools">
                <button type="button" className="home3-ask-tool" aria-label="Talk to Proton" title="Talk to Proton" onClick={onVoice}>
                    <Icon name="mic" />
                </button>
                <span className="grow" />
                <button type="submit" className={cx("home3-send", text.trim() && "ready")} aria-label="Send" disabled={!text.trim()}>
                    <Icon name="arrowUp" />
                </button>
            </div>
        </form>
    );
}

/** The person's chats with Proton, newest first, and a few questions to start with. */
function ChatHistory({ onOpen, onAsk, onNew }: { onOpen: (id: string) => void; onAsk: (question: string) => void; onNew: () => void }) {
    const permissions = usePermissions();
    const [search, setSearch] = useState("");
    const chats = useProtonChats(search.trim());
    const list = chats.data?.items ?? [];
    return (
        <aside className="home3-chats" aria-label="Chat history">
            <h2 className="home3-chats-title">Chat history</h2>
            <label className="home3-search">
                <Icon name="search" />
                <input aria-label="Search chats" placeholder="Search…" value={search} onChange={(e) => setSearch(e.target.value)} />
            </label>
            {chats.isLoading ? <Skeleton height={56} /> : list.length === 0 ? (
                <div className="home3-empty">
                    <span className="home3-empty-title">{search.trim() ? "No chats match" : "No chats yet"}</span>
                    <span className="home3-empty-sub">Your conversations with Proton will be kept here.</span>
                </div>
            ) : (
                <div className="home3-chat-list">
                    {list.slice(0, 6).map((c) => (
                        <button key={c.id} type="button" className="home3-chat" onClick={() => onOpen(c.id)}>
                            <span className="home3-chat-name trunc">{c.title}</span>
                        </button>
                    ))}
                </div>
            )}
            <span className="home3-try">Try asking</span>
            {startersFor(null, permissions).map((q) => (
                <button key={q} type="button" className="home3-chat" onClick={() => onAsk(q)}>
                    <span className="home3-chat-name">{q}</span>
                </button>
            ))}
            <button type="button" className="home3-new" onClick={onNew}>Create new chat</button>
        </aside>
    );
}
