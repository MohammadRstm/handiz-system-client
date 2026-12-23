import { COMPANY_TARGETS } from "./targets/company";
import { DESIGN_TARGETS } from "./targets/design";
import { EXECUTION_TARGETS } from "./targets/execution";
import { inService, type ProtonRecordKind, type RecordFn } from "./targets/kit";
import { SERVICES_TARGETS } from "./targets/services";
import { SHARED_TARGETS } from "./targets/shared";
import { SOCIAL_TARGETS } from "./targets/social";

/** A kind with a command of its own (open_project, open_client, open_person), or a window (a team is its chat): never an open_record. */
const ownCommand: RecordFn = () => null;

/**
 * Every kind of record Proton opens with open_record, and where one is here: its own page, or the page that shows it
 * with that record open, behind the person's own route access. The API reads each record through its page's own GET
 * first, so a record they can't see never gets here; this checks the route as a person's click would.
 */
export const RECORDS: Record<ProtonRecordKind, RecordFn> = {
    ...SHARED_TARGETS.records,
    ...DESIGN_TARGETS.records,
    ...EXECUTION_TARGETS.records,
    ...COMPANY_TARGETS.records,
    ...SERVICES_TARGETS.records,
    ...SOCIAL_TARGETS.records,
    project: ownCommand,
    client: ownCommand,
    person: ownCommand,
    team: ownCommand,
    // a website project opens in its form on the Website area's projects
    website_project: (a) => inService(a.p, "website", `projects?project=${a.id}`),
};

/** The area files' own keys, for the check that no two areas name the same target. */
export const AREA_TARGETS = { SHARED_TARGETS, DESIGN_TARGETS, EXECUTION_TARGETS, COMPANY_TARGETS, SERVICES_TARGETS, SOCIAL_TARGETS };
