import { useState } from "react";
import { Link } from "react-router";
import { P } from "@/app/permissions/codes";
import { usePermissions } from "@/app/permissions/usePermissions";
import Icon from "@/shared/icons/Icon";
import OpportunityForm from "./OpportunityForm";
import { useOpportunityFrom, type OpportunityDetails, type OpportunityRecord, type OpportunitySource } from "./opportunitiesApi";

type Props = {
    record: OpportunityRecord;
    source: OpportunitySource;
    /** What the record says of the work, to start the form with. */
    known: Partial<OpportunityDetails>;
};

/**
 * "Make an opportunity" on a lead, a website enquiry or an ad lead (opportunity:manage). A record makes one: once it
 * has, this is the way to it, for whoever sees the board.
 */
export default function MakeOpportunity({ record, source, known }: Props) {
    const permissions = usePermissions();
    const canView = permissions.has(P.OPPORTUNITY_VIEW);
    const made = useOpportunityFrom(record, canView);
    const [making, setMaking] = useState(false);
    // the button waits until it is known; when that can't be asked it shows, since the API refuses a second one itself
    if (!canView || made.isPending) return null;
    return (
        <>
            {made.data ? <Link className="btn" to={`/leads/opportunities/${made.data.id}`}><Icon name="briefcase" />Open its opportunity</Link>
                : permissions.has(P.OPPORTUNITY_MANAGE) && <button type="button" className="btn" onClick={() => setMaking(true)}><Icon name="briefcase" />Make an opportunity</button>}
            {making && <OpportunityForm from={{ record, source, known }} onClose={() => setMaking(false)} />}
        </>
    );
}
