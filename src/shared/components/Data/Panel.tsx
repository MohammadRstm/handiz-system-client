import type { CSSProperties, ReactNode } from "react";
import { cx } from "@/shared/utils/cx";
import { spotProps, type ProtonSpot } from "@/shared/utils/protonSpot";

type PanelProps = {
    title?: ReactNode;
    sub?: ReactNode;
    tools?: ReactNode;
    foot?: ReactNode;
    /** The body without padding (tables, lists that run edge to edge). */
    flush?: boolean;
    className?: string;
    bodyClassName?: string;
    /** The prototype often trims the body's top padding (paddingTop: 2) under a list. */
    bodyStyle?: CSSProperties;
    style?: CSSProperties;
    id?: string;
    /** The part of the page Proton names to scroll to this card. */
    spot?: ProtonSpot;
    children?: ReactNode;
};

/** A card with a head (title, sub-line, tools), a body and an optional foot: the prototype's .panel. */
export default function Panel({ title, sub, tools, foot, flush, className, bodyClassName, bodyStyle, style, id, spot, children }: PanelProps) {
    return (
        <div className={cx("panel", className)} style={style} id={id} {...spotProps(spot)}>
            {(title || tools) && (
                <div className="panel-head">
                    <div className="grow" style={{ minWidth: 0 }}>
                        {title && <div className="panel-title">{title}</div>}
                        {sub && <div className="panel-sub">{sub}</div>}
                    </div>
                    {tools && <div className="panel-tools">{tools}</div>}
                </div>
            )}
            {children !== undefined && <div className={cx("panel-body", flush && "flush", bodyClassName)} style={bodyStyle}>{children}</div>}
            {foot && <div className="panel-foot">{foot}</div>}
        </div>
    );
}

type PageHeadProps = {
    title: ReactNode;
    sub?: ReactNode;
    crumbs?: ReactNode;
    actions?: ReactNode;
};

/** A page's title, sub-line and actions: the prototype's .page-head. */
export function PageHead({ title, sub, crumbs, actions }: PageHeadProps) {
    return (
        <div className="page-head">
            <div className="grow" style={{ minWidth: 0 }}>
                {crumbs && <div className="crumbs">{crumbs}</div>}
                <h1 className="page-title">{title}</h1>
                {sub && <div className="page-sub">{sub}</div>}
            </div>
            {actions && <div className="page-actions">{actions}</div>}
        </div>
    );
}
