import { useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { isStatus, toApiError } from "@/api/errors";
import { MissingRecord } from "@/app/pages/NotFound";
import { P } from "@/app/permissions/codes";
import { usePermissions } from "@/app/permissions/usePermissions";
import { canOpen } from "@/app/routing/routeTable";
import { useClient } from "@/domains/shared/clients/clientsApi";
import { Banner } from "@/shared/components/Data/Bits";
import Panel, { PageHead } from "@/shared/components/Data/Panel";
import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { toast } from "@/shared/components/Feedback/toast";
import AutoGrowTextarea from "@/shared/components/Forms/AutoGrowTextarea";
import { FieldError } from "@/shared/components/Forms/Field";
import { Toggle } from "@/shared/components/Forms/Filters";
import MenuButton from "@/shared/components/Overlays/MenuButton";
import Modal from "@/shared/components/Overlays/Modal";
import { countryName } from "@/shared/format/phone";
import { fmtDateY, fmtTime } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import { LEAD_SERVICE } from "../leadSearchApi";
import ContactWindow from "./ContactWindow";
import MoveWindow from "./MoveWindow";
import OpportunityForm, { NextStepFields } from "./OpportunityForm";
import {
    LOST_REASON, MAX, OPEN_STAGES, SOURCE, STAGE, isOpenStage, useAddOpportunityNote, useDeleteOpportunity, useOpportunity, useUpdateOpportunity,
    type Opportunity, type OpportunityEvent, type OpportunityStage,
} from "./opportunitiesApi";
import WinWindow from "./WinWindow";

/**
 * One opportunity (opportunity:view): what the work is, who to talk to, what happens next, and everything that happened,
 * which is never changed. With opportunity:manage it is moved, won, lost, changed or deleted here.
 */
export default function OpportunityPage() {
    const { id } = useParams();
    const opportunityId = Number(id);
    const valid = Number.isInteger(opportunityId) && opportunityId > 0;
    const query = useOpportunity(valid ? opportunityId : null);
    if (!valid || isStatus(query.error, 404)) return <MissingRecord title="Opportunity not found" to="/leads/opportunities" back="Back to the board" />;
    if (query.isError && !query.data) return <div className="page"><LoadError error={query.error} retry={() => query.refetch()} what="the opportunity" /></div>;
    if (!query.data) return <div className="page" aria-busy="true"><SkeletonLines lines={8} /></div>;
    return <OpportunityView key={query.data.summary.id} opportunity={query.data} />;
}

function OpportunityView({ opportunity }: { opportunity: Opportunity }) {
    const canManage = usePermissions().has(P.OPPORTUNITY_MANAGE);
    const o = opportunity.summary;
    const stage = STAGE[o.stage];
    return (
        <div className="page">
            <PageHead title={<span dir="auto">{o.name}</span>}
                crumbs={<><Link to="/leads/opportunities">Opportunities</Link><Icon name="chevronRight" /><span>Opportunity</span></>}
                sub={
                    <span className="row wrap">
                        <span className={stage.badge} title={stage.hint}>{stage.label}</span>
                        {o.late && <span className="badge badge-removed">Late</span>}
                        <span dir="auto">{o.organisation}</span>
                        <span>Since {fmtDateY(o.stageSince)}</span>
                    </span>
                }
                actions={canManage ? <Actions opportunity={opportunity} /> : undefined} />

            {isOpenStage(o.stage) && opportunity.sameCompany.length > 0 && (
                <Banner tone="hold">
                    The board has other open work for this company: {opportunity.sameCompany.map((other, i) => (
                        <span key={other.id}>{i > 0 && ", "}<Link className="link" to={`/leads/opportunities/${other.id}`}>{other.name}</Link> ({STAGE[other.stage].label})</span>
                    ))}.
                </Banner>
            )}

            <div className="post-edit mt">
                <div className="sa">
                    {isOpenStage(o.stage) && <NextStep key={`${o.nextStep}-${o.nextStepOn}`} opportunity={opportunity} canManage={canManage} />}
                    <History opportunity={opportunity} canManage={canManage} />
                </div>
                <div className="post-side">
                    <Panel title="The work">
                        <dl className="ad-facts">
                            <Fact label="Company or person"><span dir="auto">{o.organisation}</span></Fact>
                            <Fact label="Service">{o.service ? LEAD_SERVICE[o.service] : "–"}</Fact>
                            <Fact label="Where">{[o.city, o.market && countryName(o.market)].filter(Boolean).join(", ") || "–"}</Fact>
                            <Fact label="How it was found"><Origin opportunity={opportunity} /></Fact>
                            {opportunity.introducedBy && <Fact label="Introduced by"><span dir="auto">{opportunity.introducedBy}</span></Fact>}
                            <Fact label="Owner">{o.owner.name}</Fact>
                            {o.lostReason && <Fact label="Why it was lost">{LOST_REASON[o.lostReason]}</Fact>}
                            {opportunity.client && <Fact label="Client"><ClientLink client={opportunity.client} /></Fact>}
                            <Fact label="Added">{opportunity.createdBy.name}, {fmtDateY(opportunity.createdAt)}</Fact>
                        </dl>
                    </Panel>
                    <Contact opportunity={opportunity} canManage={canManage} />
                </div>
            </div>
        </div>
    );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
    return <div><dt>{label}</dt><dd>{children}</dd></div>;
}

/** Won, the other stages, and the form; deleting is behind the last menu, since it takes the history with it. */
function Actions({ opportunity }: { opportunity: Opportunity }) {
    const permissions = usePermissions();
    const o = opportunity.summary;
    const open = isOpenStage(o.stage);
    const [moving, setMoving] = useState<OpportunityStage | null>(null);
    const [winning, setWinning] = useState(false);
    const [editing, setEditing] = useState(false);
    const [deleting, setDeleting] = useState(false);
    // winning names the client it became, so it takes seeing the clients of a business
    const canWin = open && permissions.has(P.CLIENT_VIEW) && permissions.visibleDomains.length > 0;
    const stages: OpportunityStage[] = [...OPEN_STAGES.filter((s) => s !== o.stage), ...(open ? ["lost" as const] : [])];
    return (
        <>
            {canWin && <button type="button" className="btn btn-primary" onClick={() => setWinning(true)}><Icon name="check" />Won</button>}
            <MenuButton buttonClass="btn" align="right" label={open ? "Move to" : "Open again"} text={<>{open ? "Move to" : "Open again"}<Icon name="chevronDown" /></>}>
                {(close) => stages.map((s) => (
                    <button key={s} type="button" className="pop-item" title={STAGE[s].hint} onClick={() => { close(); setMoving(s); }}>{STAGE[s].label}</button>
                ))}
            </MenuButton>
            <button type="button" className="btn" onClick={() => setEditing(true)}><Icon name="edit" />Edit</button>
            <MenuButton icon="dotsV" label="More" align="right">
                {(close) => <button type="button" className="pop-item danger" onClick={() => { close(); setDeleting(true); }}><Icon name="trash" />Delete</button>}
            </MenuButton>
            {moving && <MoveWindow opportunity={opportunity} to={moving} onClose={() => setMoving(null)} />}
            {winning && <WinWindow opportunity={opportunity} onClose={() => setWinning(false)} />}
            {editing && <OpportunityForm opportunity={opportunity} onClose={() => setEditing(false)} />}
            {deleting && <DeleteWindow opportunity={opportunity} onClose={() => setDeleting(false)} />}
        </>
    );
}

function DeleteWindow({ opportunity, onClose }: { opportunity: Opportunity; onClose: () => void }) {
    const navigate = useNavigate();
    const remove = useDeleteOpportunity(opportunity.summary.id);
    return (
        <Modal size="sm" title="Delete this opportunity?" onClose={onClose}
            foot={
                <>
                    <div className="grow">{remove.error ? <span className="err" role="alert"><Icon name="alert" /><ErrorMessage error={remove.error} /></span> : null}</div>
                    <button type="button" className="btn" onClick={onClose}>Cancel</button>
                    <button type="button" className="btn btn-danger" disabled={remove.isPending}
                        onClick={() => remove.mutate(undefined, { onSuccess: () => { toast({ text: "Opportunity deleted", icon: "checkCircle" }); navigate("/leads/opportunities"); } })}>
                        <Icon name="trash" />Delete
                    </button>
                </>
            }>
            <p>Its history goes with it, and it can't be undone. Work that went no further is better moved to Lost, which keeps why.</p>
        </Modal>
    );
}

/** The lead, enquiry or ad lead it was made from, linked for someone who may see that record. */
function Origin({ opportunity }: { opportunity: Opportunity }) {
    const from = opportunity.madeFrom;
    const source = SOURCE[opportunity.summary.source];
    if (!from) return <>{source}</>;
    const to = from.kind === "lead_search" ? `/leads/leads/${from.id}` : from.kind === "enquiry" ? `/social/enquiries?enquiry=${from.id}` : `/social/leads?lead=${from.id}`;
    return <Link className="link" to={to}>{source}</Link>;
}

function ClientLink({ client }: { client: NonNullable<Opportunity["client"]> }) {
    const permissions = usePermissions();
    const found = useClient(client.id).data;
    if (client.id == null) return <>A client</>;
    return found && permissions.canSeeDomain(found.domain) && canOpen(permissions, found.domain, `clients/${found.id}`)
        ? <Link className="link" to={`/${found.domain}/clients/${found.id}`}>{client.name}</Link>
        : <>{client.name}</>;
}

/** What happens next and by when. An empty one means nothing is planned, which the board marks. */
function NextStep({ opportunity, canManage }: { opportunity: Opportunity; canManage: boolean }) {
    const o = opportunity.summary;
    const update = useUpdateOpportunity(o.id);
    const [text, setText] = useState(o.nextStep ?? "");
    const [on, setOn] = useState(o.nextStepOn ?? "");
    const changed = text.trim() !== (o.nextStep ?? "") || on !== (o.nextStepOn ?? "");
    const missing = on !== "" && !text.trim();
    if (!canManage) {
        return (
            <Panel title="Next step">
                {o.nextStep ? <p style={{ margin: 0 }} dir="auto">{o.nextStep}{o.nextStepOn && <span className="muted"> by {fmtDateY(o.nextStepOn)}</span>}</p> : <p className="muted">None.</p>}
            </Panel>
        );
    }
    const save = () => update.mutate({ details: null, ownerId: null, nextStep: { text: text.trim() || null, on: on || null } }, {
        onSuccess: () => toast({ text: "Next step saved", icon: "checkCircle" }),
    });
    return (
        <Panel title="Next step" sub="What happens next, and by when."
            foot={
                <>
                    <div className="grow">{update.error ? <span className="err" role="alert"><Icon name="alert" /><ErrorMessage error={update.error} /></span> : null}</div>
                    <button type="button" className="btn btn-primary btn-sm" disabled={!changed || missing || update.isPending} onClick={save}>Save the next step</button>
                </>
            }>
            <NextStepFields text={text} on={on} setText={setText} setOn={setOn} error={missing ? "Say what the next step is, or take its date away." : undefined} />
        </Panel>
    );
}

/** The person to talk to: typed by a person, and only once someone was in touch with them, or when they wrote first. */
function Contact({ opportunity, canManage }: { opportunity: Opportunity; canManage: boolean }) {
    const [editing, setEditing] = useState(false);
    const c = opportunity.contact;
    return (
        <Panel title="Who to talk to"
            tools={canManage && (opportunity.canKeepContact || c) && <button type="button" className="btn btn-sm" onClick={() => setEditing(true)}><Icon name={c ? "edit" : "plus"} />{c ? "Edit" : "Add"}</button>}>
            {c ? (
                <dl className="ad-facts">
                    {(c.name || c.role) && <Fact label="Name"><span dir="auto">{c.name ?? "–"}</span>{c.role && <div className="muted" dir="auto">{c.role}</div>}</Fact>}
                    {c.email && <Fact label="Email"><a className="link" href={`mailto:${c.email}`}>{c.email}</a></Fact>}
                    {c.phone && <Fact label="Phone"><a className="link" href={`tel:${c.phone}`}>{c.phone}</a></Fact>}
                    {c.deletedOn && <Fact label="Kept until">{fmtDateY(c.deletedOn)}<div className="muted">Then deleted, 12 months after it was lost</div></Fact>}
                </dl>
            ) : (
                <p className="muted">
                    {opportunity.canKeepContact ? "Nobody yet."
                        : isOpenStage(opportunity.summary.stage) ? "Someone's details are kept once the company has been in touch with them: move it to Contacted first."
                            : "Nobody was in touch with them, so nobody's details are kept."}
                </p>
            )}
            {editing && <ContactWindow opportunity={opportunity} onClose={() => setEditing(false)} />}
        </Panel>
    );
}

/** Everything that happened, newest first, and adding a note to it. A line of it is never changed. */
function History({ opportunity, canManage }: { opportunity: Opportunity; canManage: boolean }) {
    const add = useAddOpportunityNote(opportunity.summary.id);
    const [text, setText] = useState("");
    const [contactMade, setContactMade] = useState(false);
    const save = () => add.mutate({ text: text.trim(), contactMade }, {
        onSuccess: () => { setText(""); setContactMade(false); toast({ text: "Note added", icon: "checkCircle" }); },
    });
    return (
        <Panel title="History" sub="Every move, note and contact. It can't be changed.">
            {canManage && (
                <div className="stack" style={{ gap: 8, marginBottom: 14 }}>
                    <AutoGrowTextarea id="opp-note" className="textarea" dir="auto" minRows={2} maxRows={8} value={text} maxLength={MAX.note} aria-label="A note"
                        placeholder="What was said, what they asked for" onChange={(e) => setText(e.target.value)} />
                    <FieldError message={add.error ? toApiError(add.error).message : undefined} />
                    <div className="row wrap">
                        {opportunity.canKeepContact && (
                            <span className="row" style={{ gap: 8 }}>
                                <Toggle checked={contactMade} onChange={setContactMade} label="Someone was in touch with them" />
                                <span className="muted">Someone was in touch with them</span>
                            </span>
                        )}
                        <div className="grow" />
                        <button type="button" className="btn btn-sm" disabled={!text.trim() || add.isPending} onClick={save}>Add the note</button>
                    </div>
                </div>
            )}
            {opportunity.history.map((e) => <Line key={e.id} event={e} />)}
        </Panel>
    );
}

function Line({ event: e }: { event: OpportunityEvent }) {
    const { title, text } = wordsOf(e);
    return (
        <div className="entry">
            <div className="grow">
                <div className="entry-desc"><b>{title}</b>{text && <div dir="auto" style={{ whiteSpace: "pre-wrap" }}>{text}</div>}</div>
                <div className="entry-meta">{e.by.name} · {fmtDateY(e.at)}, {fmtTime(e.at)}</div>
            </div>
        </div>
    );
}

function wordsOf(e: OpportunityEvent): { title: string; text: string | null } {
    const stage = (s: OpportunityStage | null) => (s ? STAGE[s].label : "");
    // the API ends a next step with its day as a key, "(by 2027-01-15)"
    const text = e.text?.replace(/\(by (\d{4}-\d{2}-\d{2})\)$/, (_, day: string) => `(by ${fmtDateY(day)})`) ?? null;
    switch (e.kind) {
        case "created": return { title: `Added at ${stage(e.toStage)}`, text: text && `Next step: ${text}` };
        case "moved": return { title: `${stage(e.fromStage)} to ${stage(e.toStage)}`, text: e.text };
        case "owner": return { title: "New owner", text: e.text };
        case "next_step": return { title: text ? "Next step" : "Next step taken away", text };
        case "contact_made": return { title: "In touch with them", text: e.text };
        case "note": return { title: "Note", text: e.text };
    }
}
