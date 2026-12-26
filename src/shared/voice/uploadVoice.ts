import { http } from "@/api/http";
import type { Schemas } from "@/api/types";
import { voiceExtension } from "./voiceFormat";

/** A recorded voice note as the multipart form the API takes. */
export function voiceForm(blob: Blob): FormData {
    const form = new FormData();
    // the API reads the format from the file's first bytes; the name just carries the right extension
    form.append("file", new File([blob], `voice-note.${voiceExtension(blob.type)}`, { type: blob.type }));
    return form;
}

/** Uploads a recorded voice note, for attaching its id afterwards (to a message or a daily log). */
export async function uploadVoice(blob: Blob): Promise<Schemas["FileResponse"]> {
    return (await http.post<Schemas["FileResponse"]>("/files/voice", voiceForm(blob))).data;
}
