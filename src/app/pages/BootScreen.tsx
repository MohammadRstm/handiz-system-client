import { useAppName } from "@/shared/brand";
import { COMPANY_MARK, COMPANY_MARK_BOX } from "@/shared/components/Identity/companyMark";

/** While the app loads and the session is restored: the company's mark, breathing, above what is happening. */
export default function BootScreen() {
    // the name this browser last saw, as the branding may not have loaded yet
    const appName = useAppName();
    return (
        <div className="boot" aria-busy="true">
            <svg className="boot-logo" width="60" height="49" viewBox={COMPANY_MARK_BOX} aria-hidden="true">
                <path fill="currentColor" d={COMPANY_MARK} />
            </svg>
            <p className="boot-text">Loading {appName.replace(/\.$/, "")}…</p>
        </div>
    );
}
