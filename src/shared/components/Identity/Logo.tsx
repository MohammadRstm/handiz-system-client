import { useBrand } from "@/shared/brand";
import { COMPANY_MARK, COMPANY_MARK_BOX } from "./companyMark";
import { useBranding } from "./useBranding";

/**
 * The company logo when one is uploaded, otherwise the company's mark on a tile, as on the favicon. In the monochrome
 * look the logo is black artwork shown whole, white in dark mode (brand.css).
 */
export default function Logo({ size = 27 }: { size?: number }) {
    const branding = useBranding();
    const monochrome = useBrand().theme === "monochrome";
    if (branding.data?.hasLogo) {
        return (
            <img
                className={monochrome ? "logo-mark brand-art" : "logo-mark"}
                // the file changes with every new logo, so a cached old one is never shown
                src={`/api/company/logo?v=${branding.data.logoFileId ?? ""}`}
                width={size}
                height={size}
                alt=""
                style={{ width: size, height: size, borderRadius: monochrome ? 0 : 8, objectFit: monochrome ? "contain" : "cover" }}
            />
        );
    }

    return (
        <svg className="logo-mark" viewBox="0 0 28 28" width={size} height={size} aria-hidden="true">
            {/* the mark in white on a black tile in light and dark mode alike, as on the favicon and the app's icon */}
            <rect x="0.6" y="0.6" width="26.8" height="26.8" rx="8" fill="#000000" />
            <svg x="3.5" y="5" width="21" height="17.1" viewBox={COMPANY_MARK_BOX}>
                <path fill="#FFFFFF" d={COMPANY_MARK} />
            </svg>
        </svg>
    );
}
