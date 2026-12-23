import { useSearchParams } from "react-router";

/**
 * A window a link asks a page to open (`?plan=1`, and what Proton's open_surface sends): it is asked for while the
 * person may open it, and clearing it takes the flag off the address when the window closes. The page still opens it
 * only through the permission and data checks it makes for its own button.
 */
export function useAskedWindow(flag: string, allowed: boolean): readonly [boolean, () => void] {
    const [params, setParams] = useSearchParams();
    const asked = allowed && params.get(flag) === "1";
    const clear = () => {
        if (!params.has(flag)) return;
        const next = new URLSearchParams(params);
        next.delete(flag);
        setParams(next, { replace: true });
    };
    return [asked, clear] as const;
}
