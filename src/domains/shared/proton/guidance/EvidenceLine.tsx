import { useLocation } from "react-router";
import Icon from "@/shared/icons/Icon";
import type { EvidencePlace, TurnEvidence } from "./guidance";

type EvidenceLineProps = {
    evidence: TurnEvidence;
    /** The newest answer: the way back from an older one's page would lead somewhere they have long left. */
    newest: boolean;
    onOpen: (place: EvidencePlace) => void;
    onBack: () => void;
};

const sentence = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;

/** Where an answer's figures show: the page opened for it with the way back, or a button to it, and the others behind it. */
export default function EvidenceLine({ evidence: { main, links, opened }, newest, onOpen, onBack }: EvidenceLineProps) {
    const { pathname } = useLocation();
    const mayGoBack = newest && opened?.from && opened.to.split("?")[0] === pathname;
    // none of them shows the conclusion itself: they are what it was worked out from
    const workedOut = !main && links.every((l) => l.fit === "sources");
    return (
        <div className="proton-evidence">
            {main && (opened
                ? (
                    <div className="muted" role="status">
                        {opened.from ? `Opened ${main.opens.label} to show it.` : `It's on this page: ${main.opens.label}.`}
                        {mayGoBack && <button className="btn btn-quiet btn-sm" onClick={onBack}>Go back</button>}
                    </div>
                )
                : <button className="btn btn-sm" onClick={() => onOpen(main)}><Icon name="eye" /> Show {main.opens.label}</button>)}
            {main?.differs && <div className="muted">{sentence(main.differs)}</div>}
            {links.length > 0 && (
                <div className="chips">
                    <span className="muted">{workedOut ? "Worked out from" : "See also"}</span>
                    {links.map((link, i) => (
                        <button key={i} className="chip" title={link.differs ? sentence(link.differs) : undefined} onClick={() => onOpen(link)}>{link.opens.label}</button>
                    ))}
                </div>
            )}
        </div>
    );
}
