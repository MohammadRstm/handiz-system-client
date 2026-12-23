import { useSearchParams } from "react-router";
import type { BoqKind } from "./boqsApi";

/** What ?boq= says besides a BOQ's number: the window to start one (Proton opens these). */
const NEW: Record<string, BoqKind> = { "new-draft": "internal", "new-client": "client", "new-vo": "vo" };

/**
 * Opens a BOQ through the link (?boq=12), so one can be linked to and the back button closes it. ?boq=new-draft,
 * new-client and new-vo open the window that starts one, and ?boqsend=1 beside a BOQ's number opens its send window.
 * Opening a window only shows it: nothing is made or sent until the person decides in it.
 */
export function useBoqLinks() {
    const [params, setParams] = useSearchParams();
    const raw = params.get("boq");
    const id = Number(raw);
    return {
        /** The BOQ the link asks for, if it names one. */
        id: Number.isInteger(id) && id > 0 ? id : null,
        /** The kind of BOQ the link asks to start, if it does. */
        starting: raw != null && Object.hasOwn(NEW, raw) ? NEW[raw] : null,
        /** The link asks for the send window of the BOQ it names. */
        sending: params.get("boqsend") === "1",
        open: (boqId: number) => { params.set("boq", String(boqId)); params.delete("boqsend"); setParams(params); },
        close: () => { params.delete("boq"); params.delete("boqsend"); setParams(params, { replace: true }); },
        /** Takes the send request off the link once its window is closed. */
        closeSend: () => { if (params.has("boqsend")) { params.delete("boqsend"); setParams(params, { replace: true }); } },
    };
}
