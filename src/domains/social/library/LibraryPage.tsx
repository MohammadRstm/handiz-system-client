import { useEffect, useEffectEvent, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { useSearchParams } from "react-router";
import { loadFailed } from "@/api/queryState";
import { usePermissions } from "@/app/permissions/usePermissions";
import { P } from "@/app/permissions/codes";
import { Banner } from "@/shared/components/Data/Bits";
import Pager from "@/shared/components/Data-Tables/Pager";
import Panel, { PageHead } from "@/shared/components/Data/Panel";
import Empty from "@/shared/components/Feedback/Empty";
import LoadError from "@/shared/components/Feedback/LoadError";
import Skeleton from "@/shared/components/Feedback/Skeleton";
import { ChipGroup, SearchInput } from "@/shared/components/Forms/Filters";
import useDebounce from "@/shared/hooks/useDebounce";
import { fmtBytes } from "@/shared/format/bytes";
import { plural } from "@/shared/format/labels";
import Icon from "@/shared/icons/Icon";
import { cx } from "@/shared/utils/cx";
import AssetWindow from "./AssetWindow";
import LibraryGrid from "./LibraryGrid";
import LibraryUploadQueue from "./LibraryUploadQueue";
import { KINDS, LIBRARY_PAGE_SIZE, useLibraryFollowsMaking, useSocialAssets, useSocialGenerations, type LibraryKind, type LibrarySource } from "./libraryApi";
import MakingStrip from "./MakingStrip";
import { useUploads } from "./useUploads";
import { useAskedWindow } from "../useAskedWindow";
import ProjectPicturesWindow from "./ProjectPicturesWindow";
import WebsitePicturesWindow from "./WebsitePicturesWindow";

const SOURCES: { value: LibrarySource; label: string }[] = [
    { value: "all", label: "All" },
    { value: "upload", label: "Uploaded" },
    { value: "website", label: "From the website" },
    { value: "project", label: "From a project" },
    { value: "generated", label: "Made with AI" },
];

const MAX_TIMER_MS = 2 ** 31 - 1;

const carriesFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");

/**
 * The Social media area's home: the pictures and videos its posts are made from (any social media permission to look,
 * social:manage to add, change and delete). Pictures are added by upload or brought in from the website, videos by
 * upload, and each gets a working copy and a thumbnail once the API has prepared it.
 */
export default function LibraryPage() {
    const [params, setParams] = useSearchParams();
    const [typed, setTyped] = useState("");
    const search = useDebounce({ debounceTimeMs: 300, value: typed.trim() });
    const [source, setSource] = useState<LibrarySource>("all");
    const [kind, setKind] = useState<LibraryKind>("all");
    const [page, setPage] = useState(1);
    const [bringing, setBringing] = useState(false);
    const [fromProject, setFromProject] = useState(false);
    // a project's pictures are Design's to open: social media's own staff don't see Design, so they have no such button
    const permissions = usePermissions();
    const canTakeFromProjects = permissions.canSeeDomain("design") && permissions.has(P.SOCIAL_MANAGE);
    const query = useSocialAssets({ search, source, kind, page });
    const uploads = useUploads();
    // what Higgsfield is making: when a job ends, what it made is in the library
    const generations = useSocialGenerations();
    useLibraryFollowsMaking(generations.data?.items);
    const canMake = !!generations.data?.available && generations.data.canMake;
    const top = useRef<HTMLDivElement>(null);
    const chooser = useRef<HTMLInputElement>(null);
    // dragging over a child fires enter and leave on the way: the zone counts how deep the pointer is
    const depth = useRef(0);
    const [dropping, setDropping] = useState(false);
    const data = query.data;

    const linkedId = Number(params.get("item"));
    const openId = Number.isInteger(linkedId) && linkedId > 0 ? linkedId : null;
    const open = (id: number | null) => {
        if (id != null) params.set("item", String(id));
        else params.delete("item");
        // ?make=1 asks for the Make window on the item it came with, and only that one
        params.delete("make");
        setParams(params, { replace: id == null });
    };

    // thumbnail links are short-lived: the list is asked again when they have run out, or when a picture fails to load, once
    const expires = data?.linksExpireAt;
    const retried = useRef<string | undefined>(undefined);
    const reload = useEffectEvent(() => { void query.refetch(); });
    useEffect(() => {
        if (!expires) return;
        // (a timer can't wait longer than this; a link that far off is looked at again then)
        const timer = setTimeout(reload, Math.min(MAX_TIMER_MS, Math.max(0, new Date(expires).getTime() - Date.now())));
        return () => clearTimeout(timer);
    }, [expires]);
    const imageFailed = () => {
        if (retried.current === expires) return;
        retried.current = expires;
        void query.refetch();
    };

    const canUpload = !!data && data.canManage && data.storageReady;
    // ?website=1 and ?project=1 (from Proton) open the import windows the buttons do, for whoever has those buttons
    const [askedWebsite, clearWebsite] = useAskedWindow("website", canUpload);
    const [askedProject, clearProject] = useAskedWindow("project", canUpload && canTakeFromProjects);

    function add(list: File[]) {
        if (data && list.length > 0) uploads.add(list, { extensions: data.acceptedExtensions, maxBytes: data.maxBytes, maxVideoBytes: data.maxVideoBytes });
    }

    function chosen(e: ChangeEvent<HTMLInputElement>) {
        add(Array.from(e.target.files ?? []));
        // the same file can be chosen again
        e.target.value = "";
    }

    // Files dropped on the library go to it. Where they can't be taken, a drop still must not open the file in place of the page.
    function dragEnter(e: DragEvent) {
        if (!carriesFiles(e)) return;
        e.preventDefault();
        depth.current++;
        if (canUpload) setDropping(true);
    }
    function dragOver(e: DragEvent) {
        if (!carriesFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = canUpload ? "copy" : "none";
    }
    function dragLeave(e: DragEvent) {
        if (!carriesFiles(e)) return;
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setDropping(false);
    }
    function drop(e: DragEvent) {
        const list = Array.from(e.dataTransfer?.files ?? []);
        if (list.length === 0) return;
        e.preventDefault();
        depth.current = 0;
        setDropping(false);
        if (canUpload) add(list);
    }

    const accept = data?.acceptedExtensions.map((e) => `.${e}`).join(",");
    // the server takes videos: the page speaks of both, and offers the choice between them
    const videos = !!data && data.maxVideoBytes > 0;
    const things = videos ? "pictures and videos" : "pictures";
    const filtered = search !== "" || source !== "all" || kind !== "all";

    return (
        <div className="page">
            <PageHead title="Library" sub={`The ${things} your posts are made from.`}
                actions={canUpload && (
                    <>
                        <button type="button" className="btn" onClick={() => setBringing(true)}><Icon name="browser" />Website pictures</button>
                        {canTakeFromProjects && <button type="button" className="btn" onClick={() => setFromProject(true)}><Icon name="folder" />Project pictures</button>}
                        <button type="button" className="btn btn-primary" onClick={() => chooser.current?.click()}><Icon name="upload" />{videos ? "Add pictures or videos" : "Add pictures"}</button>
                        <input ref={chooser} type="file" multiple hidden accept={accept} aria-label={videos ? "Pictures or videos to add" : "Pictures to add"} onChange={chosen} />
                    </>
                )} />
            <div ref={top} />
            {loadFailed(query) ? <Panel><LoadError error={query.error} retry={() => query.refetch()} what="the library" /></Panel>
                : !data ? <Loading />
                    : (
                        <div className={cx("pc-drop", dropping && "on")} onDragEnter={dragEnter} onDragOver={dragOver} onDragLeave={dragLeave} onDrop={drop}>
                            {dropping && <div className="pc-drop-cue" aria-hidden="true">Drop to add to the library</div>}
                            <Panel>
                                <div className="pc-strip">
                                    <span>{`${plural(data.usage.items, "item")} · ${fmtBytes(data.usage.bytes)} in storage · media is kept for ${data.retentionDays} days`}</span>
                                </div>
                                {!data.storageReady && (
                                    <div className="pc-note">
                                        <Banner tone="hold" icon="alert">File storage isn't set up on the server yet, so nothing can be added. Ask your administrator.</Banner>
                                    </div>
                                )}
                                <div className="filters">
                                    <SearchInput value={typed} onChange={(v) => { setTyped(v); setPage(1); }} placeholder={`Search ${things}`} width={220} aria-label={`Search ${things}`} />
                                    <ChipGroup value={source} aria-label="Source" options={SOURCES} onChange={(v) => { setSource(v); setPage(1); }} />
                                    {videos && <ChipGroup value={kind} aria-label="Kind" options={KINDS} onChange={(v) => { setKind(v); setPage(1); }} />}
                                </div>
                                <LibraryUploadQueue rows={uploads.rows} onCancel={uploads.cancel} onRetry={uploads.retry} onDismiss={uploads.dismiss} />
                                {generations.data && <MakingStrip jobs={generations.data.items} />}
                                {data.items.length > 0 ? (
                                    <LibraryGrid items={data.items} canManage={data.canManage} onOpen={open} onImageFailed={imageFailed} />
                                ) : filtered ? (
                                    <Empty art="search" title={videos ? "Nothing matches" : "No pictures match"} text="Try another search or source." />
                                ) : (
                                    <Empty art="projects" title={videos ? "Nothing here yet" : "No pictures yet"}
                                        text={canUpload ? `Add ${things} from your computer, drag them here, or bring some in from the website.` : `The ${things} the social media team adds will show here.`} />
                                )}
                                <Pager page={data.page} pageSize={LIBRARY_PAGE_SIZE} total={data.totalCount} onPage={setPage} anchor={top} />
                            </Panel>
                        </div>
                    )}
            {data && openId != null && <AssetWindow id={openId} canManage={data.canManage} canMake={canMake} startMaking={params.get("make") === "1"} onClose={() => open(null)} />}
            {data && (bringing || askedWebsite) && <WebsitePicturesWindow onClose={() => { setBringing(false); clearWebsite(); }} />}
            {data && (fromProject || askedProject) && <ProjectPicturesWindow onClose={() => { setFromProject(false); clearProject(); }} />}
        </div>
    );
}

function Loading() {
    return (
        <div className="panel"><div className="panel-body">
            <div className="lib-grid" aria-busy="true" aria-label="Loading">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                    <div key={i} className="lib-tile">
                        <div className="lib-thumb"><Skeleton width="100%" height="100%" style={{ borderRadius: 0 }} /></div>
                        <div className="lib-body"><Skeleton width="70%" height={13} /><Skeleton width="45%" style={{ marginTop: 6 }} /></div>
                    </div>
                ))}
            </div>
        </div></div>
    );
}
