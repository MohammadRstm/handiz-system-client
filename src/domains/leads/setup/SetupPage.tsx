import { useState } from "react";
import { useSearchParams } from "react-router";
import { loadFailed } from "@/api/queryState";
import Panel, { PageHead } from "@/shared/components/Data/Panel";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { ChipGroup } from "@/shared/components/Forms/Filters";
import { fmtDateY } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import { clickable } from "@/shared/utils/clickable";
import { rowProps } from "@/shared/utils/protonSpot";
import { LEAD_INTENT, languageName, useLeadSearchProfile, useObjectives, type Objective, type Profile } from "../leadSearchApi";
import ObjectiveWindow from "./ObjectiveWindow";
import ProfileWindow from "./ProfileWindow";
import { WINDOW } from "./setupForm";

type Show = "active" | "off" | "review" | "all";

/**
 * Lead Search's Setup page (lead_search:view): the company profile and the objectives, the only things a search is
 * given. With lead_search:run (the API's canEdit) the profile is edited, and objectives added, changed, switched off or
 * marked high value. The Arabic objectives carry a "needs review" mark until a native speaker has read them.
 */
export default function SetupPage() {
    const profile = useLeadSearchProfile();
    return (
        <div className="page">
            <PageHead title="Setup" sub="What every search is given: the company profile and the objectives. Both are sent to the search providers." />
            {loadFailed(profile) ? <LoadError error={profile.error} retry={() => profile.refetch()} what="the profile" />
                : !profile.data ? <SkeletonLines lines={8} />
                    : (
                        <>
                            <ProfilePanel profile={profile.data} />
                            <ObjectivesPanel profile={profile.data} />
                        </>
                    )}
        </div>
    );
}

function ProfilePanel({ profile }: { profile: Profile }) {
    const [editing, setEditing] = useState(false);
    // a link (?profile=edit, as Proton opens it) opens the form for those who may edit the profile
    const [params, setParams] = useSearchParams();
    const linkedEdit = params.get("profile") === "edit" && profile.canEdit;
    const stopEditing = () => {
        setEditing(false);
        if (params.has("profile")) {
            params.delete("profile");
            setParams(params, { replace: true });
        }
    };
    const lists: [string, string[]][] = [
        ["Services", profile.services], ["Kinds of project", profile.projectTypes], ["Clients it looks for", profile.idealClients],
        ["Signs of work", profile.signals], ["Left out", profile.exclusions],
    ];
    return (
        <Panel title="Company profile"
            sub={`Last changed ${fmtDateY(profile.updatedAt)}${profile.updatedBy ? ` by ${profile.updatedBy.name}` : ""}.`}
            tools={profile.canEdit && <button type="button" className="btn btn-sm" onClick={() => setEditing(true)}><Icon name="edit" />Edit</button>}>
            <dl className="stack" style={{ gap: 10 }}>
                <div><dt className="muted">What the company does</dt><dd style={{ whiteSpace: "pre-wrap" }}>{profile.description}</dd></div>
                <div>
                    <dt className="muted">Markets</dt>
                    <dd>{profile.markets.map((m) => `${m.name} (${m.code}: ${m.languages.map(languageName).join(", ")})`).join("; ")}</dd>
                </div>
                {lists.map(([title, items]) => (
                    <div key={title}><dt className="muted">{title}</dt><dd>{items.length ? items.join("; ") : <span className="muted">None</span>}</dd></div>
                ))}
                <div><dt className="muted">Pages a search checks</dt><dd>{profile.pagesToCheck}</dd></div>
            </dl>
            {(editing || linkedEdit) && <ProfileWindow profile={profile} onClose={stopEditing} />}
        </Panel>
    );
}

function ObjectivesPanel({ profile }: { profile: Profile }) {
    const query = useObjectives();
    const [show, setShow] = useState<Show>("active");
    const [picked, setPicked] = useState<Objective | "new" | null>(null);
    // a link opens an objective (?objective=<id>, read-only without the right to edit) or the new one's form (?objective=new)
    const [params, setParams] = useSearchParams();
    const asked = params.get("objective");
    const linked = asked === "new" ? (query.data?.canEdit ? "new" as const : null) : query.data?.items.find((o) => String(o.id) === asked) ?? null;
    const open = picked ?? linked;
    const setOpen = (next: Objective | "new" | null) => {
        setPicked(next);
        if (next == null && params.has("objective")) {
            params.delete("objective");
            setParams(params, { replace: true });
        }
    };
    const items = query.data?.items ?? [];
    const count = (s: Show) => items.filter((o) => shows(o, s)).length;
    const listed = items.filter((o) => shows(o, show));

    return (
        <Panel className="mt" title="Objectives" spot="setup_objectives" sub="What a search looks for: one kind of opportunity in one market and language, with its queries."
            tools={query.data?.canEdit && <button type="button" className="btn btn-sm" onClick={() => setOpen("new")}><Icon name="plus" />Add an objective</button>}>
            {loadFailed(query) ? <LoadError error={query.error} retry={() => query.refetch()} what="the objectives" />
                : !query.data ? <SkeletonLines lines={6} /> : (
                    <>
                        <div className="filters">
                            <ChipGroup value={show} onChange={setShow} aria-label="Objectives shown" options={[
                                { value: "active", label: "Active", count: count("active") },
                                { value: "review", label: "Needs review", count: count("review") },
                                { value: "off", label: "Switched off", count: count("off") },
                                { value: "all", label: "All", count: items.length },
                            ]} />
                        </div>
                        {listed.length === 0 ? <p className="muted">No objective here.</p> : (
                            <div className="tbl-wrap">
                                <table className="tbl tbl-min">
                                    <thead>
                                        <tr><th>Code</th><th>Market</th><th>Language</th><th>Category</th><th>Looks for</th><th>Intent</th><th /></tr>
                                    </thead>
                                    <tbody>
                                        {listed.map((o) => (
                                            <tr key={o.id} className="click" {...clickable(() => setOpen(o))} {...rowProps("lead_search_objective", o.id)}>
                                                <td className="nowrap"><b>{o.code}</b></td>
                                                <td className="nowrap">{o.market}{o.city && <span className="muted"> · {o.city}</span>}</td>
                                                <td className="nowrap">{languageName(o.language)}{o.dialect && <span className="muted"> · dialect</span>}</td>
                                                <td>{o.category}</td>
                                                <td className="nowrap">{WINDOW[o.window].label}</td>
                                                <td className="nowrap">{LEAD_INTENT[o.intent]}</td>
                                                <td className="nowrap">
                                                    <span className="row wrap" style={{ gap: 4 }}>
                                                        {!o.active && <span className="badge badge-archived">Off</span>}
                                                        {o.highValue && <span className="badge badge-new">High value</span>}
                                                        {o.needsReview && <span className="badge badge-hold">Needs review</span>}
                                                    </span>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </>
                )}
            {open && (
                <ObjectiveWindow objective={open === "new" ? null : open} markets={profile.markets} canEdit={query.data?.canEdit ?? false}
                    onClose={() => setOpen(null)} />
            )}
        </Panel>
    );
}

function shows(o: Objective, show: Show): boolean {
    if (show === "active") return o.active;
    if (show === "off") return !o.active;
    if (show === "review") return o.needsReview;
    return true;
}
