import { useState } from "react";
import { Link } from "react-router";
import { loadFailed } from "@/api/queryState";
import { P } from "@/app/permissions/codes";
import { usePermissions } from "@/app/permissions/usePermissions";
import Panel, { PageHead } from "@/shared/components/Data/Panel";
import Empty from "@/shared/components/Feedback/Empty";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { ChipGroup, SearchInput } from "@/shared/components/Forms/Filters";
import { fmtDateY } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import PermissionLetterWindow from "../letter/PermissionLetterWindow";
import { useAskedWindow } from "../useAskedWindow";
import CampaignPicture from "./CampaignPicture";
import CampaignWindow from "./CampaignWindow";
import { aboutOf, campaignMatches, countsText, type CampaignFilter } from "./campaignRules";
import { useCampaigns, type SocialCampaignSummary } from "./campaignsApi";
import { rowProps } from "@/shared/utils/protonSpot";

const FILTERS: { value: CampaignFilter; label: string }[] = [
    { value: "all", label: "All" },
    { value: "waiting", label: "With posts waiting" },
    { value: "drafts", label: "With drafts" },
    { value: "proton", label: "Made by Proton" },
];

/**
 * The Campaigns page: the company's campaigns, newest first (any social media permission). A row opens the campaign; whoever
 * manages social media starts one.
 */
export default function CampaignsPage() {
    const query = useCampaigns();
    const [starting, setStarting] = useState(false);
    const [letter, setLetter] = useState(false);
    const canLetter = usePermissions().has(P.SOCIAL_MANAGE);
    const data = query.data;
    // ?new=1 and ?letter=1 (from Proton) open the same windows the buttons do, for whoever may
    const [askedNew, clearNew] = useAskedWindow("new", !!data?.canManage);
    const [askedLetter, clearLetter] = useAskedWindow("letter", canLetter);
    const [search, setSearch] = useState("");
    const [filter, setFilter] = useState<CampaignFilter>("all");
    const shown = data?.items.filter((c) => campaignMatches(c, search, filter)) ?? [];

    return (
        <div className="page">
            <PageHead title="Campaigns" sub="Named runs of posts about one thing."
                actions={(
                    <>
                        {canLetter && <button type="button" className="btn" onClick={() => setLetter(true)}><Icon name="mail" />Permission letter</button>}
                        {data?.canManage && <button type="button" className="btn btn-primary" onClick={() => setStarting(true)}><Icon name="plus" />New campaign</button>}
                    </>
                )} />
            {loadFailed(query) ? <Panel><LoadError error={query.error} retry={() => query.refetch()} what="the campaigns" /></Panel>
                : !data ? <Panel><SkeletonLines lines={5} /></Panel>
                    : (
                        <Panel spot="campaigns_list">
                            {data.items.length > 0 && (
                                <div className="filters">
                                    <SearchInput value={search} onChange={setSearch} placeholder="Search campaigns" width={220} aria-label="Search campaigns" />
                                    <ChipGroup value={filter} aria-label="Show" options={FILTERS} onChange={setFilter} />
                                </div>
                            )}
                            {shown.length > 0 ? (
                                <ul className="campaign-grid" aria-label="Campaigns">
                                    {shown.map((campaign) => <CampaignCard key={campaign.id} campaign={campaign} />)}
                                </ul>
                            ) : data.items.length > 0 ? (
                                <Empty art="search" title="No campaigns match" text="Try another search or another filter." />
                            ) : (
                                <Empty art="projects" title="No campaigns yet"
                                    text={data.canManage ? "Start one with New campaign, then write its posts or ask Proton to plan them." : "The campaigns the social media team plans will show here."} />
                            )}
                        </Panel>
                    )}
            {(starting || askedNew) && <CampaignWindow onClose={() => { setStarting(false); clearNew(); }} />}
            {(letter || askedLetter) && <PermissionLetterWindow onClose={() => { setLetter(false); clearLetter(); }} />}
        </div>
    );
}

function CampaignCard({ campaign }: { campaign: SocialCampaignSummary }) {
    const about = aboutOf(campaign);
    return (
        <li {...rowProps("social_campaign", campaign.id)}>
            <Link className="campaign-card" to={`/social/campaigns/${campaign.id}`}>
                <CampaignPicture fileId={campaign.websiteProject?.pictureFileId} cover />
                <span className="campaign-card-body">
                    <strong className="campaign-card-name">{campaign.name}</strong>
                    {about && <span className="muted trunc">About {about}</span>}
                    {campaign.brief && <span className="campaign-card-brief muted">{campaign.brief}</span>}
                    <span className="grow" />
                    <span className="post-marks"><span className="post-mark"><Icon name="edit" />{countsText(campaign)}</span></span>
                    <span className="post-meta muted">
                        {campaign.createdBy && <>{campaign.createdBy.name} · </>}
                        {fmtDateY(campaign.createdAt)}
                        {campaign.byProton && <> · <span className="badge">Proton</span></>}
                    </span>
                </span>
            </Link>
        </li>
    );
}
