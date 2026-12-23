import { P } from "@/app/permissions/codes";
import { inArea, onDesignProject, type Ask, type AreaTargets, type PageQueryFn, type RecordAsk } from "./kit";

/** A record's ask as a window's: records have no section or tab, and the helpers take an Ask. */
const asAsk = (a: RecordAsk): Ask => ({ p: a.p, domain: a.domain, current: a.current, id: a.id, section: null, tab: null, area: a.area });

/** my_work and requirements show one project's part when Proton names the project. */
const ofProject: PageQueryFn = (a) => (a.parentId != null ? `project=${a.parentId}` : null);

/**
 * Design's own windows and records: time off, departments, planned hours, a contributor, the BOA, a work entry, a
 * requirement, a meeting, a variation order. Each opens on the page that shows it, by a flag in its link that the
 * page reads (departments=, department=, contributor=, boa=, view=, meeting=, requirement=, entry=).
 */
export const DESIGN_TARGETS = {
    surfaces: {
        request_time_off: (a) => inArea(a, "time-off?new=1", a.p.has(P.TIME_OFF_REQUEST)),
        // the departments' windows are on a client project's Financials tab, for those who see its money
        department_shares: (a) => onDesignProject(a, "tab=financials&departments=shares", a.p.has(P.FINANCIAL_VIEW) && a.p.has(P.FINANCIAL_WRITE)),
        departments_history: (a) => onDesignProject(a, "tab=financials&departments=history", a.p.has(P.FINANCIAL_VIEW)),
        // planned hours are hours, not money: those who don't see the money plan them on the Analytics tab
        plan_hours: (a) => !a.p.has(P.PROJECT_EDIT) ? null
            : a.p.has(P.FINANCIAL_VIEW) ? onDesignProject(a, "tab=financials&departments=plan")
                : onDesignProject(a, "tab=analytics&departments=plan", a.p.has(P.WORK_ENTRY_VIEW_ALL)),
        department_cost: (a) => a.itemId != null ? onDesignProject(a, `tab=financials&department=${a.itemId}`, a.p.has(P.FINANCIAL_VIEW)) : null,
        project_contributor: (a) => a.itemId != null ? onDesignProject(a, `tab=contributors&contributor=${a.itemId}`, a.p.has(P.WORK_ENTRY_VIEW_ALL)) : null,
        // a new row, or the row named: the BOA tab opens its editor
        boa_entry: (a) => onDesignProject(a, `tab=boa&boa=${a.itemId ?? "new"}`, a.p.has(P.BOA_MANAGE)),
        // a Design project file's name, on its files tab
        rename_project_file: (a) => a.itemId != null ? onDesignProject(a, `tab=files&rename=${a.itemId}`, a.p.has(P.PROJECT_VIEW)) : null,
    },
    records: {
        // the person's page shows it to those who see people; anyone else sees their own on their profile
        work_entry: (a) => (a.parentId != null ? inArea(asAsk(a), `people/${a.parentId}?entry=${a.id}`, a.p.has(P.EMPLOYEE_VIEW)) : null)
            ?? inArea(asAsk(a), `profile?entry=${a.id}`, a.p.has(P.WORK_ENTRY_VIEW_OWN)),
        // a project's Requirements tab for those who open projects, else the employee's own list of what is assigned to them
        requirement: (a) => (a.parentId != null ? inArea(asAsk(a), `projects/${a.parentId}?tab=requirements&requirement=${a.id}`, a.p.has(P.REQUIREMENT_VIEW)) : null)
            ?? inArea(asAsk(a), a.parentId != null ? `requirements?project=${a.parentId}` : "requirements", a.p.has(P.REQUIREMENT_VIEW)),
        // the Calendar opens on the meeting's own month with its details (and notes) open
        meeting: (a) => inArea(asAsk(a), `calendar?meeting=${a.id}`, a.p.has(P.PROJECT_VIEW)),
        // a variation order has no window of its own: its project's VOs tab marks it
        design_vo: (a) => a.parentId != null ? inArea(asAsk(a), `projects/${a.parentId}?tab=vos&view=${a.id}`, a.p.has(P.FINANCIAL_VIEW)) : null,
    },
    pageQueries: {
        my_work: ofProject,
        requirements: ofProject,
    },
} satisfies AreaTargets;
