import { useRef } from "react";
import { useFileUrl } from "@/shared/files/useFileUrl";
import Icon from "@/shared/icons/Icon";
import { SITE_LOG_MAX_PHOTOS } from "./siteLogsApi";
import type { LogPhoto, LogPhotos } from "./useLogPhotos";

function Thumb({ photo, onRemove }: { photo: LogPhoto; onRemove: () => void }) {
    const { url } = useFileUrl(photo.id, 160);
    return (
        <div className="msg-attach-thumb">
            {url && <img src={url} alt={photo.name} />}
            <button className="icon-btn" type="button" onClick={onRemove} aria-label={`Remove ${photo.name}`}><Icon name="x" /></button>
        </div>
    );
}

/** Under a daily log's words: its photos, each with a remove button, and a button to add more (up to ten). */
export default function LogPhotosField({ photos }: { photos: LogPhotos }) {
    const input = useRef<HTMLInputElement>(null);
    const count = photos.photos.length;
    return (
        <div className="log-photos-field">
            {count > 0 && (
                <div className="msg-attach-preview" role="group" aria-label="Photos on this log">
                    {photos.photos.map((p) => <Thumb key={p.id} photo={p} onRemove={() => photos.remove(p.id)} />)}
                </div>
            )}
            {count < SITE_LOG_MAX_PHOTOS && (
                <button type="button" className="btn btn-sm" disabled={photos.uploading} onClick={() => input.current?.click()}>
                    <Icon name="attach" />{photos.uploading ? "Uploading…" : count ? "Add more photos" : "Add photos"}
                </button>
            )}
            <input ref={input} type="file" accept="image/*" multiple hidden aria-label="Photos to add" onChange={(e) => {
                const files = [...(e.target.files ?? [])];
                e.target.value = "";
                if (files.length) void photos.add(files);
            }} />
            {photos.error && <div className="err mt-s" role="alert" style={{ fontSize: "11.5px" }}><Icon name="alert" />{photos.error}</div>}
        </div>
    );
}
