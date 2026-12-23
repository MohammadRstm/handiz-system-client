import { useRef, useState, type ReactNode } from "react";
import AutoGrowTextarea from "@/shared/components/Forms/AutoGrowTextarea";
import { errorMessage } from "@/api/errors";
import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import { loadFailed } from "@/api/queryState";
import Panel from "@/shared/components/Data/Panel";
import LoadError from "@/shared/components/Feedback/LoadError";
import { SkeletonLines } from "@/shared/components/Feedback/Skeleton";
import { toast } from "@/shared/components/Feedback/toast";
import { FieldError } from "@/shared/components/Forms/Field";
import { SwitchRow } from "@/shared/components/Forms/Filters";
import { useFormErrors } from "@/shared/hooks/useFormErrors";
import Icon from "@/shared/icons/Icon";
import { Thumb } from "./WebsitePictures";
import PlaceFields from "./WebsitePlaceFields";
import { Link } from "react-router";
import Modal from "@/shared/components/Overlays/Modal";
import { fmtDateY } from "@/shared/format/time";
import { rowProps } from "@/shared/utils/protonSpot";
import {
    moved, PICTURE_TYPES, uploadPictures, useCheckWatermark, useSetContactEmail, useSetFavicon, useSetUnderConstruction, useWebsiteContent, useWebsiteList, type ListKind,
    type WebsiteContent,
} from "./websiteApi";
import { linkError, placeError, splitPosition } from "./websiteRules";
import { useSearchParams } from "react-router";
import FilledNote from "@/domains/shared/proton/FilledNote";
import { useProtonForm, type FormFill } from "@/domains/shared/proton/formFill";

/** The values a fill gives, set over a row's own (only those it gives, and only when they differ), and their names. */
function filled<Body extends Record<string, string>>(body: Body, given: Partial<Record<keyof Body, string | null | undefined>>, names: Partial<Record<keyof Body, string>>) {
    let next = body;
    const done: string[] = [];
    for (const key of Object.keys(given) as (keyof Body)[]) {
        const value = given[key];
        if (value == null || value === body[key]) continue;
        next = { ...next, [key]: value };
        done.push(names[key] ?? String(key));
    }
    return { body: next, done };
}

/** The content once loaded; a skeleton, or what went wrong, until then. */
function WithContent({ children }: { children: (content: WebsiteContent) => ReactNode }) {
    const query = useWebsiteContent();
    if (query.data) return <>{children(query.data)}</>;
    return (
        <div className="panel"><div className="panel-body">
            {loadFailed(query) ? <LoadError error={query.error} retry={() => query.refetch()} what="the website's content" /> : <SkeletonLines lines={5} />}
        </div></div>
    );
}

type Problems = Record<string, string | false>;

type ListSpec<Row extends { id: number }, Body> = {
    kind: ListKind;
    /** The form Proton fills for a row of this list. */
    form: "website_service" | "website_location" | "website_social_link";
    fromFill: (fill: FormFill, body: Body) => { body: Body; done: string[] };
    /** What one row is called: "service", "office", "link". */
    noun: string;
    blank: Body;
    fromRow: (row: Row) => Body;
    /** The request body: trimmed, numbers as numbers. */
    clean: (body: Body) => object;
    problems: (body: Body) => Problems;
    view: (row: Row) => { title: ReactNode; text?: ReactNode };
    fields: (body: Body, set: (body: Body) => void, show: (field: string) => string | undefined, touch: (field: string) => () => void) => ReactNode;
};

/** One of the website's ordered lists, edited in place: add, change, remove (after asking) and move up or down. */
function OrderedList<Row extends { id: number }, Body>({ spec, rows, canManage }: { spec: ListSpec<Row, Body>; rows: Row[]; canManage: boolean }) {
    const list = useWebsiteList<object>(spec.kind);
    const [picked, setPicked] = useState<number | "new" | null>(null);
    // ?add=1 opens a new row, ?edit={id} a row's editor (Proton fills them there)
    const [params, setParams] = useSearchParams();
    const linked = !canManage ? null : params.get("add") === "1" ? "new" as const : rows.find((r) => String(r.id) === params.get("edit"))?.id ?? null;
    const editing = picked ?? linked;
    const setEditing = (next: number | "new" | null) => {
        setPicked(next);
        if (next == null && (params.has("add") || params.has("edit"))) {
            params.delete("add");
            params.delete("edit");
            setParams(params, { replace: true });
        }
    };
    const ids = rows.map((r) => r.id);
    return (
        <>
            {rows.length === 0 && editing !== "new" && <div className="muted">Nothing here yet.</div>}
            {rows.map((row, index) => editing === row.id
                ? <RowEditor key={row.id} recordId={row.id} spec={spec} initial={spec.fromRow(row)} save={(body, done) => list.update.mutate({ id: row.id, body }, { onSuccess: done })}
                    pending={list.update.isPending} error={list.update.error} onDone={() => setEditing(null)} />
                : <ListRow key={row.id} form={spec.form} id={row.id} view={spec.view(row)} noun={spec.noun} canManage={canManage} first={index === 0} last={index === rows.length - 1}
                    busy={list.order.isPending || list.remove.isPending}
                    onEdit={() => { list.update.reset(); setEditing(row.id); }}
                    onMove={(by) => list.order.mutate(moved(ids, row.id, by))}
                    onRemove={(done) => list.remove.mutate(row.id, { onSettled: done })} />)}
            {editing === "new" && (
                <RowEditor recordId={null} spec={spec} initial={spec.blank} save={(body, done) => list.add.mutate(body, { onSuccess: done })}
                    pending={list.add.isPending} error={list.add.error} onDone={() => setEditing(null)} />
            )}
            {(list.order.error ?? list.remove.error) != null && <FieldError message={errorMessage(list.order.error ?? list.remove.error)} />}
            {canManage && editing !== "new" && (
                <button className="btn btn-sm mt-s" onClick={() => { list.add.reset(); setEditing("new"); }}><Icon name="plus" />Add {spec.noun}</button>
            )}
        </>
    );
}

type ListRowProps = {
    form: ListSpec<{ id: number }, object>["form"];
    id: number;
    view: { title: ReactNode; text?: ReactNode };
    noun: string;
    canManage: boolean;
    first: boolean;
    last: boolean;
    busy: boolean;
    onEdit: () => void;
    onMove: (by: -1 | 1) => void;
    onRemove: (done: () => void) => void;
};

function ListRow({ form, id, view, noun, canManage, first, last, busy, onEdit, onMove, onRemove }: ListRowProps) {
    const [confirming, setConfirming] = useState(false);
    return (
        <div className="switch-row" {...rowProps(form, id)}>
            <div className="grow">
                <div style={{ fontWeight: 600 }}>{view.title}</div>
                {view.text && <p style={{ whiteSpace: "pre-line" }}>{view.text}</p>}
            </div>
            {canManage && (confirming ? (
                <div className="row" style={{ gap: 6 }}>
                    <span className="muted" style={{ fontSize: 12 }}>Remove this {noun} from the website?</span>
                    <button className="btn btn-sm btn-danger" disabled={busy} onClick={() => onRemove(() => setConfirming(false))}>Remove</button>
                    <button className="btn btn-sm" onClick={() => setConfirming(false)}>Keep</button>
                </div>
            ) : (
                <div className="row" style={{ gap: 4 }}>
                    <button className="icon-btn" aria-label={`Move ${noun} up`} disabled={busy || first} onClick={() => onMove(-1)}><Icon name="arrowUp" /></button>
                    <button className="icon-btn" aria-label={`Move ${noun} down`} disabled={busy || last} onClick={() => onMove(1)}><Icon name="arrowDown" /></button>
                    <button className="btn btn-sm btn-quiet" onClick={onEdit}>Edit</button>
                    <button className="btn btn-sm btn-quiet" onClick={() => setConfirming(true)}>Remove</button>
                </div>
            ))}
        </div>
    );
}

type RowEditorProps<Row extends { id: number }, Body> = {
    /** The row being edited, or null for a new one. */
    recordId: number | null;
    spec: ListSpec<Row, Body>;
    initial: Body;
    save: (body: object, done: () => void) => void;
    pending: boolean;
    error: unknown;
    onDone: () => void;
};

function RowEditor<Row extends { id: number }, Body>({ recordId, spec, initial, save, pending, error, onDone }: RowEditorProps<Row, Body>) {
    const [body, setBody] = useState(initial);
    // Proton fills the row asked for; the person saves it, and only then does the website show it
    const proton = useProtonForm(spec.form, recordId, (fill) => {
        const result = spec.fromFill(fill, body);
        if (result.done.length > 0) setBody(result.body);
        return result.done;
    });
    const errors = useFormErrors();
    const problems = spec.problems(body);
    function submit() {
        if (pending) return;
        if (Object.values(problems).some(Boolean)) return errors.tried();
        save(spec.clean(body), () => { toast({ text: "Saved", sub: "It's on the website", icon: "checkCircle" }); onDone(); });
    }
    return (
        <div className="switch-row" style={{ alignItems: "flex-start" }} {...proton.guard}>
            <div className="grow" onKeyDown={(e) => { if (e.key === "Escape") onDone(); }}>
                <FilledNote fields={proton.filled} />
                {spec.fields(body, setBody, (field) => errors.show(field, problems[field]), errors.touch)}
                {error != null && <FieldError message={errorMessage(error)} />}
            </div>
            <div className="row" style={{ gap: 6 }}>
                <button className="btn btn-sm btn-primary" disabled={pending} onClick={submit}>Save</button>
                <button className="btn btn-sm" onClick={onDone}>Cancel</button>
            </div>
        </div>
    );
}

/** A labelled input of a row editor, with its live error. */
function Input({ id, label, value, onChange, onBlur, error, placeholder, multiline, maxLength, optional }: {
    id: string; label: string; value: string; onChange: (v: string) => void; onBlur: () => void; error?: string; placeholder?: string; multiline?: boolean; maxLength?: number;
    /** Not required on its own (an office's place is its coordinates or its city). */
    optional?: boolean;
}) {
    return (
        <div className="field">
            <label className={optional ? "label" : "label required"} htmlFor={id}>{label}</label>
            {multiline
                ? <AutoGrowTextarea id={id} className="input" minRows={3} maxRows={25} value={value} placeholder={placeholder} maxLength={maxLength} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} />
                : <input id={id} className="input" value={value} placeholder={placeholder} maxLength={maxLength} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} />}
            <FieldError message={error} />
        </div>
    );
}

const required = (value: string, message: string) => !value.trim() && message;
type ServiceBody = { title: string; description: string };
type LocationBody = { city: string; country: string; latitude: string; longitude: string; address: string; phone: string };
type LinkBody = { label: string; url: string };

const SERVICES: ListSpec<WebsiteContent["services"][number], ServiceBody> = {
    kind: "services",
    form: "website_service",
    fromFill: (fill, b) => filled(b, { title: fill.websiteService?.title, description: fill.websiteService?.description }, { title: "service" }),
    noun: "service",
    blank: { title: "", description: "" },
    fromRow: (s) => ({ title: s.title, description: s.description }),
    clean: (b) => ({ title: b.title.trim(), description: b.description.trim() }),
    problems: (b) => ({ title: required(b.title, "Name the service."), description: required(b.description, "Describe the service.") }),
    view: (s) => ({ title: s.title, text: s.description }),
    fields: (b, set, show, touch) => (
        <>
            <Input id="ws-title" label="Service" value={b.title} maxLength={120} placeholder="e.g. Interior design" onChange={(title) => set({ ...b, title })} onBlur={touch("title")} error={show("title")} />
            <Input id="ws-description" label="Description" value={b.description} maxLength={1000} multiline onChange={(description) => set({ ...b, description })} onBlur={touch("description")} error={show("description")} />
        </>
    ),
};

/** A position typed or pasted: "33.8938, 35.5018" fills both boxes. */
function positionInput(b: LocationBody, which: "latitude" | "longitude", value: string): LocationBody {
    const both = splitPosition(value);
    return both ? { ...b, latitude: both[0], longitude: both[1] } : { ...b, [which]: value };
}

const LOCATIONS: ListSpec<WebsiteContent["locations"][number], LocationBody> = {
    kind: "locations",
    form: "website_location",
    fromFill: (fill, b) => {
        const v = fill.websiteLocation;
        const result = filled(b, { country: v?.country, city: v?.city, address: v?.address, phone: v?.phone }, {});
        // a new place gets its own point once saved
        const moved = result.body.city !== b.city || result.body.country !== b.country;
        return moved ? { body: { ...result.body, latitude: "", longitude: "" }, done: result.done } : result;
    },
    noun: "office",
    blank: { city: "", country: "", latitude: "", longitude: "", address: "", phone: "" },
    // a point picked in the city goes back unchanged, so it stays while the city does
    fromRow: (l) => ({ city: l.city, country: l.country, latitude: String(l.latitude), longitude: String(l.longitude), address: l.address, phone: l.phone }),
    clean: (b) => ({
        city: b.city.trim() || null, country: b.country.trim() || null, address: b.address.trim(), phone: b.phone.trim(),
        latitude: b.latitude.trim() ? Number(b.latitude) : null, longitude: b.longitude.trim() ? Number(b.longitude) : null,
    }),
    problems: (b) => ({
        place: !b.latitude.trim() && !b.longitude.trim() && (!b.city.trim() || !b.country.trim()) && "Choose the office's country and city, or type its coordinates.",
        position: placeError(b.latitude, b.longitude),
        address: required(b.address, "Enter the address."),
        phone: required(b.phone, "Enter the phone number."),
    }),
    view: (l) => ({
        title: `${l.city}, ${l.country}`,
        text: `${l.address}\n${l.phone} · ${l.positionApproximate ? `a point picked in ${l.city}` : `${l.latitude}, ${l.longitude}`}`,
    }),
    fields: (b, set, show, touch) => (
        <>
            <div className="hint" style={{ marginTop: 0 }}>Choose the country and city, or type the exact coordinates: the city is then found from them.</div>
            <PlaceFields idPrefix="wl" country={b.country} city={b.city} cityOptional={false} cityError={show("place")}
                onChange={(country, city) => set({ ...b, country, city })} onBlur={touch("place")} />
            <div className="grid g-2">
                <Input id="wl-lat" label="Latitude" optional value={b.latitude} placeholder="e.g. 33.8938" onChange={(v) => set(positionInput(b, "latitude", v))} onBlur={touch("position")} error={show("position")} />
                <Input id="wl-lng" label="Longitude" optional value={b.longitude} placeholder="e.g. 35.5018" onChange={(v) => set(positionInput(b, "longitude", v))} onBlur={touch("position")} />
            </div>
            <Input id="wl-address" label="Address" value={b.address} maxLength={300} onChange={(address) => set({ ...b, address })} onBlur={touch("address")} error={show("address")} />
            <Input id="wl-phone" label="Phone" value={b.phone} maxLength={50} placeholder="e.g. +961 1 234 567" onChange={(phone) => set({ ...b, phone })} onBlur={touch("phone")} error={show("phone")} />
        </>
    ),
};

const LINKS: ListSpec<WebsiteContent["socialLinks"][number], LinkBody> = {
    kind: "social-links",
    form: "website_social_link",
    fromFill: (fill, b) => filled(b, { label: fill.websiteSocialLink?.label, url: fill.websiteSocialLink?.url }, { label: "name", url: "link" }),
    noun: "link",
    blank: { label: "", url: "" },
    fromRow: (l) => ({ label: l.label, url: l.url }),
    clean: (b) => ({ label: b.label.trim(), url: b.url.trim() }),
    problems: (b) => ({ label: required(b.label, "Name the link, e.g. Instagram."), url: linkError(b.url) }),
    view: (l) => ({ title: l.label, text: l.url }),
    fields: (b, set, show, touch) => (
        <div className="grid g-2">
            <Input id="wk-label" label="Name" value={b.label} maxLength={50} placeholder="e.g. Instagram" onChange={(label) => set({ ...b, label })} onBlur={touch("label")} error={show("label")} />
            <Input id="wk-url" label="Link" value={b.url} maxLength={500} placeholder="https://instagram.com/…" onChange={(url) => set({ ...b, url })} onBlur={touch("url")} error={show("url")} />
        </div>
    ),
};

/** What the company offers: title and description, in the website's order. */
export function ServicesTab() {
    return (
        <WithContent>{(c) => (
            <Panel title="Services" sub="What the company does, listed on the website in this order.">
                <OrderedList spec={SERVICES} rows={c.services} canManage={c.canManage} />
            </Panel>
        )}</WithContent>
    );
}

/** The company's offices: points on the website's globe, and addresses and maps on its contact page. */
export function LocationsTab() {
    return (
        <WithContent>{(c) => (
            <Panel title="Locations" sub="The company's offices: shown on the website's globe and its contact page, with a map.">
                <OrderedList spec={LOCATIONS} rows={c.locations} canManage={c.canManage} />
            </Panel>
        )}</WithContent>
    );
}

/** The company email the website shows and its contact form sends to, and the footer's social links. */
export function ContactTab() {
    return (
        <WithContent>{(c) => (
            <>
                <ContactEmail content={c} />
                <Panel className="mt" spot="website_social_links" title="Social links" sub="Shown in the website's footer, in this order.">
                    <OrderedList spec={LINKS} rows={c.socialLinks} canManage={c.canManage} />
                </Panel>
            </>
        )}</WithContent>
    );
}

function ContactEmail({ content }: { content: WebsiteContent }) {
    const save = useSetContactEmail();
    const errors = useFormErrors();
    const [email, setEmail] = useState(content.contactEmail ?? "");
    const changed = email.trim() !== (content.contactEmail ?? "");
    const problem = email.trim() && !/^[^\s@?%,;<>]+@[^\s@?%,;<>]+\.[^\s@?%,;<>]+$/.test(email.trim()) && "Enter an email like hello@company.com.";

    function submit() {
        if (save.isPending || !changed) return;
        if (problem) return errors.tried();
        save.mutate(email.trim(), { onSuccess: () => toast({ text: "Contact email saved", sub: email.trim() || "The website shows none now", icon: "checkCircle" }) });
    }

    return (
        <Panel title="Contact email" sub="Shown on the website's contact page. Messages from its contact form are emailed here. It's the company's email in Settings too.">
            <div className="row" style={{ gap: 8, alignItems: "flex-start" }}>
                <div className="field grow">
                    <input className="input" type="email" aria-label="Contact email" placeholder="hello@company.com" value={email} disabled={!content.canManage}
                        onChange={(e) => setEmail(e.target.value)} onBlur={errors.touch("email")} onKeyDown={(e) => { if (e.key === "Enter") submit(); }} />
                    {errors.show("email", problem) ? <FieldError message={errors.show("email", problem)} />
                        : save.error != null ? <FieldError message={errorMessage(save.error)} />
                            : !content.contactEmail && <div className="hint">Until one is set, the website's contact form can't send.</div>}
                </div>
                {content.canManage && changed && (
                    <>
                        <button className="btn btn-sm btn-primary" disabled={save.isPending} onClick={submit}>Save</button>
                        <button className="btn btn-sm" onClick={() => setEmail(content.contactEmail ?? "")}>Cancel</button>
                    </>
                )}
            </div>
        </Panel>
    );
}

/** Whether the website is live or under construction, and its favicon: a small square picture in the browser tab. */
export function SiteTab() {
    return <WithContent>{(c) => <><UnderConstruction content={c} /><Favicon content={c} />{c.canManage && <WatermarkCheckPanel />}</>}</WithContent>;
}

/**
 * The website under construction: it then shows only its construction page, which links to Contact, and its Contact
 * and Privacy pages. One button, after a confirmation, switches it either way.
 */
function UnderConstruction({ content }: { content: WebsiteContent }) {
    const set = useSetUnderConstruction();
    const [confirming, setConfirming] = useState(false);
    const since = content.underConstructionSince;
    const down = since != null;

    function confirm() {
        set.mutate(!down, {
            onSuccess: () => {
                setConfirming(false);
                toast(down
                    ? { text: "The website is back", sub: "Every page shows again within a minute", icon: "checkCircle" }
                    : { text: "The website is under construction", sub: "Visitors see the construction page within a minute", icon: "checkCircle" });
            },
        });
    }

    return (
        <Panel title="Under construction">
            <SwitchRow title={down ? `Under construction since ${fmtDateY(since)}` : "Live"}
                description={down
                    ? "Visitors see only the construction page, which links to Contact, and the Contact and Privacy pages."
                    : "Every page of the website is shown. Putting it under construction shows only a construction page, with Contact and Privacy."}
                control={content.canManage
                    ? <button className={down ? "btn btn-sm btn-primary" : "btn btn-sm"} onClick={() => setConfirming(true)}>
                        {down ? "Bring the website back" : "Put the website under construction"}
                    </button>
                    : <span className={down ? "badge badge-hold" : "badge"}>{down ? "Under construction" : "Live"}</span>} />
            {confirming && (
                <Modal title={down ? "Bring the website back?" : "Put the website under construction?"}
                    sub={down
                        ? "Every page of the website is shown again, within a minute."
                        : "Within a minute, visitors see only the construction page, with a link to Contact. Contact and Privacy keep working."}
                    onClose={() => setConfirming(false)}
                    foot={
                        <>
                            <div className="grow">{set.error ? <span className="err"><Icon name="alert" /><ErrorMessage error={set.error} /></span> : null}</div>
                            <button className="btn" onClick={() => setConfirming(false)}>Cancel</button>
                            <button className="btn btn-primary" disabled={set.isPending} onClick={confirm}>
                                {set.isPending ? "Saving…" : down ? "Bring it back" : "Put it under construction"}
                            </button>
                        </>
                    }>
                    <p className="sec" style={{ margin: 0 }}>
                        {down ? "Projects, services and everything else you have saved are shown as they are now." : "Nothing is deleted: everything you have saved comes back with the website."}
                    </p>
                </Modal>
            )}
        </Panel>
    );
}

/**
 * Whether a picture found anywhere (a download, a screenshot) is one of the website's: they carry an invisible mark
 * that says which picture they are.
 */
function WatermarkCheckPanel() {
    const check = useCheckWatermark();
    const input = useRef<HTMLInputElement>(null);
    const result = check.data;
    return (
        <Panel title="Check a picture" spot="website_picture_check">
            <SwitchRow title="Is it ours?"
                description="The website's pictures carry an invisible mark. Choose a picture found elsewhere (a download or a screenshot) to see whether it is one of them."
                control={
                    <>
                        <button className="btn btn-sm" disabled={check.isPending} onClick={() => input.current?.click()}>
                            <Icon name="search" />{check.isPending ? "Checking…" : "Choose a picture"}
                        </button>
                        <input ref={input} type="file" accept={PICTURE_TYPES} hidden aria-label="Picture to check"
                            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) check.mutate(f); }} />
                    </>
                } />
            {check.error ? <FieldError message={errorMessage(check.error)} />
                : result && (
                    <div className={result.found ? "banner" : "banner hold"} role="status" style={{ marginTop: 8 }}>
                        <Icon name={result.found ? "checkCircle" : "info"} />
                        <div className="grow">
                            {result.found
                                ? <>It's ours: {result.projectTitle ? <>a picture of <b>{result.projectTitle}</b></> : "one of the website's pictures"} (picture {result.fileId}). The mark reads clearly in {Math.round(result.confidence * 100)}% of the picture.</>
                                : "No mark found: it isn't one of the website's pictures, or it was cropped or edited too much to tell."}
                        </div>
                    </div>
                )}
        </Panel>
    );
}

/** Across the top of every Website page while the website is under construction, so nobody forgets it is down. */
export function UnderConstructionNotice() {
    const since = useWebsiteContent().data?.underConstructionSince;
    if (since == null) return null;
    return (
        <div className="banner hold" role="status" style={{ marginBottom: 14 }}>
            <Icon name="alert" />
            <div className="grow">The website is under construction since {fmtDateY(since)}: visitors see only its construction page, Contact and Privacy.</div>
            <Link className="btn btn-sm" to="/website/site">Open Site</Link>
        </div>
    );
}

function Favicon({ content }: { content: WebsiteContent }) {
    const set = useSetFavicon();
    const input = useRef<HTMLInputElement>(null);
    const [uploading, setUploading] = useState(false);
    const [failed, setFailed] = useState<string>();

    async function pick(file: File | undefined) {
        if (!file) return;
        setUploading(true);
        setFailed(undefined);
        try {
            await set.mutateAsync((await uploadPictures([file], 256))[0]);
            toast({ text: "Favicon updated", sub: "Browsers may show the old one for a while", icon: "checkCircle" });
        } catch (e) {
            setFailed(errorMessage(e));
        } finally {
            setUploading(false);
        }
    }

    return (
        <Panel title="Site" spot="website_favicon">
            <SwitchRow title="Favicon" description="The small picture in the browser tab. A square PNG of at least 64 × 64 works best. Without one, the website keeps its own."
                control={
                    <div className="row" style={{ gap: 8 }}>
                        <Thumb fileId={content.faviconFileId} width={32} ratio={1} alt="Favicon" />
                        {content.canManage && (
                            <>
                                <button className="btn btn-sm" disabled={uploading} onClick={() => input.current?.click()}>{uploading ? "Uploading…" : content.faviconFileId == null ? "Choose" : "Replace"}</button>
                                {content.faviconFileId != null && (
                                    <button className="btn btn-sm btn-quiet" disabled={set.isPending}
                                        onClick={() => set.mutate(null, { onSuccess: () => toast({ text: "Favicon removed", icon: "checkCircle" }) })}>Remove</button>
                                )}
                                <input ref={input} type="file" accept={PICTURE_TYPES} hidden aria-label="Favicon file"
                                    onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void pick(f); }} />
                            </>
                        )}
                    </div>
                } />
            <FieldError message={failed ?? (set.error != null ? errorMessage(set.error) : undefined)} />
        </Panel>
    );
}
