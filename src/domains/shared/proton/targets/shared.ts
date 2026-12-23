import { P } from "@/app/permissions/codes";
import { inArea, inCompany, inService, type Ask, type AreaTargets, type SurfaceTarget } from "./kit";

/** A chat window, in the business the person is in or, in a service area, in its own Messages. */
const inMessages = (a: Ask, query: string, allowed: boolean): SurfaceTarget | null =>
    inArea(a, `messages?${query}`, allowed) ?? inService(a.p, a.area, `messages?${query}`, allowed);

const managesGroups = (a: Ask) => a.p.has(P.MESSAGE_MANAGE_GROUPS);

/**
 * What every area has: the person's own profile form and the chat group windows. Opening shows the form or window and
 * nothing more. A project file's rename window is Design's (targets/design.ts).
 */
export const SHARED_TARGETS = {
    surfaces: {
        // one's own profile: an employee's in their business, a service area's own profile page, everyone else's in the company area
        edit_my_profile: (a) => inArea(a, "profile?edit=1") ?? inService(a.p, a.area, "profile?edit=1") ?? inCompany(a, "profile?edit=1"),
        // the Messages page opens the window itself, for whoever has message:manage_groups (the page's own check)
        new_chat_group: (a) => inMessages(a, "groups=new", managesGroups(a)),
        all_chat_groups: (a) => inMessages(a, "groups=all", managesGroups(a)),
        manage_chat_group: (a) => (a.itemId != null ? inMessages(a, `managegroup=${a.itemId}`, managesGroups(a)) : null),
    },
    records: {
    },
} satisfies AreaTargets;
