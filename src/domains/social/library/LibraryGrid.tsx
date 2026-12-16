import Skeleton from "@/shared/components/Feedback/Skeleton";
import { ErrorMessage } from "@/shared/components/Feedback/ErrorText";
import { fmtDateY } from "@/shared/format/time";
import Icon from "@/shared/icons/Icon";
import { useDeleteSocialAsset, type SocialAsset } from "./libraryApi";
import VideoMark from "./VideoMark";

type GridProps = {
    items: SocialAsset[];
    canManage: boolean;
    onOpen: (id: number) => void;
    /** A thumbnail's link no longer worked: the list is asked for fresh ones. */
    onImageFailed: () => void;
};

/** The library's items as tiles: a picture or a video, one being prepared, or one that failed. */
export default function LibraryGrid({ items, canManage, onOpen, onImageFailed }: GridProps) {
    return (
        <ul className="lib-grid" aria-label={items.some((a) => a.kind === "video") ? "Pictures and videos" : "Pictures"}>
            {items.map((asset) => (
                <li key={asset.id} className="lib-tile">
                    {asset.status === "ready" ? <ReadyTile asset={asset} onOpen={onOpen} onImageFailed={onImageFailed} />
                        : asset.status === "processing" ? <PreparingTile asset={asset} />
                            : <FailedTile asset={asset} canManage={canManage} />}
                </li>
            ))}
        </ul>
    );
}

function ReadyTile({ asset, onOpen, onImageFailed }: { asset: SocialAsset; onOpen: (id: number) => void; onImageFailed: () => void }) {
    return (
        <>
            <button type="button" className="lib-thumb" aria-label={`Open ${asset.name}`} onClick={() => onOpen(asset.id)}>
                {asset.thumbnailUrl && <img src={asset.thumbnailUrl} alt="" loading="lazy" onError={onImageFailed} />}
                {asset.kind === "video" && <VideoMark seconds={asset.durationSeconds} />}
                {asset.source === "website" && <span className="badge lib-source">Website</span>}
                {asset.source === "project" && <span className="badge lib-source">Project</span>}
                {asset.source === "generated" && <span className="badge lib-source">Made with AI</span>}
            </button>
            <div className="lib-body">
                <div className="lib-name trunc" title={asset.name}>{asset.name}</div>
                {asset.width != null && asset.height != null && <div className="lib-line muted">{asset.width} × {asset.height}</div>}
                {asset.inUse ? <div className="lib-line muted">In a post</div>
                    : asset.deletesOn && <div className="lib-line muted">Deleted on {fmtDateY(asset.deletesOn)} unless used</div>}
            </div>
        </>
    );
}

function PreparingTile({ asset }: { asset: SocialAsset }) {
    return (
        <>
            <div className="lib-thumb" aria-busy="true"><Skeleton width="100%" height="100%" style={{ borderRadius: 0 }} /></div>
            <div className="lib-body">
                <div className="lib-name trunc" title={asset.name}>{asset.name}</div>
                <div className="lib-line muted">Preparing…</div>
            </div>
        </>
    );
}

function FailedTile({ asset, canManage }: { asset: SocialAsset; canManage: boolean }) {
    const remove = useDeleteSocialAsset(asset.id);
    return (
        <>
            <div className="lib-thumb lib-failed"><Icon name="alert" /></div>
            <div className="lib-body">
                <div className="lib-name trunc" title={asset.name}>{asset.name}</div>
                <div className="lib-line err" role="alert">{asset.failureNote ?? `This ${asset.kind === "video" ? "video" : "picture"} couldn't be prepared.`}</div>
                {remove.error != null && <div className="lib-line err" role="alert"><ErrorMessage error={remove.error} /></div>}
                {canManage && (
                    <button type="button" className="btn btn-sm lib-remove" disabled={remove.isPending} aria-label={`Remove ${asset.name}`} onClick={() => remove.mutate()}>
                        <Icon name="trash" />Remove
                    </button>
                )}
            </div>
        </>
    );
}
