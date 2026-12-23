import { useState } from "react";
import { useSearchParams } from "react-router";

/**
 * A window that opens from its link (?contributor=12, ?boa=new): what was clicked wins, else what the link names. Closing
 * clears both, so the link stops naming it. Proton and a shared link open Design's windows through these.
 */
export function useLinkedParam(key: string): [string | null, (next: string | null) => void] {
    const [params, setParams] = useSearchParams();
    const [picked, setPicked] = useState<string | null>(null);
    const set = (next: string | null) => {
        setPicked(next);
        if (next == null && params.has(key)) {
            params.delete(key);
            setParams(params, { replace: true });
        }
    };
    return [picked ?? params.get(key), set];
}

/** The same for a window about one record: the link's id, when it is a whole number above zero. */
export function useLinkedId(key: string): [number | null, (next: number | null) => void] {
    const [value, set] = useLinkedParam(key);
    const id = Number(value);
    return [Number.isInteger(id) && id > 0 ? id : null, (next) => set(next == null ? null : String(next))];
}
