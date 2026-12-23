import { P } from "@/app/permissions/codes";
import { inCompany, onRecord, type AreaTargets, type Ask, type RecordAsk } from "./kit";

/** What a record asks for, as the window ask the area's own helpers take: the project it belongs to is the page, the record its item. */
const inProject = (a: RecordAsk): Ask => ({ p: a.p, domain: a.domain, current: a.current, id: a.parentId, section: null, tab: null, itemId: a.id });
/** A record of the company area itself: no business, no project. */
const ofCompany = (a: RecordAsk): Ask => ({ p: a.p, domain: null, current: null, id: a.id, section: null, tab: null });

/**
 * The company area's windows and records: invoices, payments, blocked changes, expenses, support staff, advances, time
 * off, holidays, schedules. An invoice, a payment and a blocked change open as the same window their project already
 * has (the surfaces view_invoice, view_receipt and blocked_change), so a link to one in Proton's tables lands where its
 * own window does. Each is shown to whoever its own route or button is shown to; pay is opened here, never read.
 */
export const COMPANY_TARGETS = {
    surfaces: {
        // a draft invoice's editor, on its project
        edit_invoice: (a) => (a.itemId != null ? onRecord(a, "projects", `edit=${a.itemId}`, a.p.hasAll(P.FINANCIAL_VIEW, P.INVOICE_CREATE)) : null),
        // super admins add support staff from the company overview's People tab
        add_support_staff: (a) => inCompany(a, "overview?tab=people&addStaff=1", a.p.isSuperAdmin && a.p.hasAll(P.EMPLOYEE_VIEW, P.EMPLOYEE_INVITE, P.EMPLOYEE_PAY_MANAGE)),
        // the window on that tab, for a support staff member only (the tab checks it, as their actions menu does)
        record_staff_time_off: (a) => (a.id != null ? inCompany(a, `overview?tab=people&staffOff=${a.id}`, a.p.hasAll(P.EMPLOYEE_VIEW, P.TIME_OFF_DECIDE)) : null),
        // the person's month on Salaries, with the advance window on it (the drawer leaves it out for one's own pay)
        give_salary_advance: (a) => (a.id != null ? inCompany(a, `salaries?person=${a.id}&give=1`, a.p.hasAll(P.SALARY_VIEW, P.SALARY_ADVANCE_MANAGE)) : null),
        add_company_one_off_expense: (a) => inCompany(a, "overhead?add=one-off", a.p.has(P.OVERHEAD_MANAGE)),
    },
    records: {
        invoice: (a) => (a.parentId != null ? onRecord(inProject(a), "projects", `invoice=${a.id}`, a.p.has(P.FINANCIAL_VIEW)) : null),
        payment: (a) => (a.parentId != null ? onRecord(inProject(a), "projects", `receipt=${a.id}`, a.p.hasAll(P.FINANCIAL_VIEW, P.PAYMENT_RECORD)) : null),
        blocked_change: (a) => (a.parentId != null ? onRecord(inProject(a), "projects", `blocked=${a.id}`, a.p.has(P.FINANCIAL_VIEW)) : null),
        company_expense: (a) => inCompany(ofCompany(a), `overhead?edit=${a.id}`),
        // a one-off's link has no month: the expenses page looks back through the months for it
        company_one_off_expense: (a) => inCompany(ofCompany(a), `overhead?oneoff=${a.id}`),
        // the time off page looks through its views for the request
        time_off_request: (a) => inCompany(ofCompany(a), `time-off?request=${a.id}`),
        // the calendar opens on the holiday's month, with its window for those who set holidays
        holiday: (a) => inCompany(ofCompany(a), `calendar?holiday=${a.id}`),
        // the id is the person's: the schedules page opens their week
        schedule: (a) => inCompany(ofCompany(a), `schedules?schedule=${a.id}`),
    },
    pageQueries: {
        // the billing tab, on the overdue invoices only
        financials: (a) => (a.option === "overdue" && (a.tab == null || a.tab === "billing") ? `${a.tab == null ? "tab=billing&" : ""}overdue=1` : null),
        // the advances and the year views of Salaries; its month view needs none
        salaries: (a) => (a.tab === "advances" ? "view=advances" : a.tab === "annual" ? "view=year" : null),
    },
} satisfies AreaTargets;
