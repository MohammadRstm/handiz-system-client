import Icon from "@/shared/icons/Icon";
import { cx } from "@/shared/utils/cx";

/** What Proton has used for the answer so far, by the tools' names on screen, with a tick once it moved on from one. */
export function ToolsInUse({ tools, current }: { tools: string[]; current: string | null }) {
    if (tools.length === 0) return null;
    return (
        <ul className="proton-tools" aria-label="What Proton is using">
            {tools.map((tool) => (
                <li key={tool} className={cx("proton-tool", tool === current && "on")}>
                    {tool === current ? <span className="proton-tool-dot" aria-hidden="true" /> : <Icon name="check" />}
                    {tool}
                </li>
            ))}
        </ul>
    );
}

/** The same, as one quiet line under the finished answer. */
export function ToolsUsed({ tools }: { tools: string[] | undefined }) {
    if (!tools?.length) return null;
    return <div className="muted proton-tools-used">Used: {tools.join(" · ")}</div>;
}
