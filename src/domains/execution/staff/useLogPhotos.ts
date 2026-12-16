import { useState } from "react";
import { errorMessage } from "@/api/errors";
import type { Schemas } from "@/api/types";
import { uploadAll } from "@/shared/files/upload";
import { SITE_LOG_MAX_PHOTOS } from "./siteLogsApi";

export type LogPhoto = Pick<Schemas["FileResponse"], "id" | "name">;

/**
 * The photos of a daily log being written or changed: the ones it already has, and new ones, each uploaded as soon as
 * it is picked. `ids` are what the log saves, in order; at most SITE_LOG_MAX_PHOTOS.
 */
export function useLogPhotos(initial: LogPhoto[] = []) {
    const [photos, setPhotos] = useState<LogPhoto[]>(initial);
    const [uploading, setUploading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function add(files: File[]) {
        const room = SITE_LOG_MAX_PHOTOS - photos.length;
        const picked = files.slice(0, Math.max(room, 0));
        setError(files.length > room ? `A log takes at most ${SITE_LOG_MAX_PHOTOS} photos.` : null);
        if (!picked.length) return;
        setUploading(true);
        try {
            const ids = await uploadAll(picked);
            setPhotos((now) => [...now, ...ids.map((id, i) => ({ id, name: picked[i].name }))].slice(0, SITE_LOG_MAX_PHOTOS));
        } catch (e) {
            setError(errorMessage(e));
        } finally {
            setUploading(false);
        }
    }

    return {
        photos,
        ids: photos.map((p) => p.id),
        uploading,
        error,
        add,
        remove(id: number) { setPhotos((now) => now.filter((p) => p.id !== id)); setError(null); },
        /** Back to the saved photos (or none): a cancelled edit, or a log that was saved. */
        reset(saved: LogPhoto[] = []) { setPhotos(saved); setError(null); },
    };
}

export type LogPhotos = ReturnType<typeof useLogPhotos>;
