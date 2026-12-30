import type { Schemas } from "@/api/types";

/*
 * The company's pipeline in the API's shape, as of Tuesday 15 December 2026. Written by hand from docs/finance.md ("The
 * pipeline"), with the figures the API gave the eval studio: Faqra Chalet's client BOQ waiting 30 days (to chase),
 * Batroun Beach House's sent 5 days ago, Aley Villa agreed and not invoiced with a VO waiting, Dbayeh Offices unpriced,
 * three leads from Lead Search, and nine open opportunities.
 */

const basis: Schemas["InsightBasisResponse"] = {
    method: "Leads come from Lead Search. Quoted: Execution's client BOQs and VOs sent and not yet agreed, at the site's rates.",
    assumptions: ["Quoted revenue leaves TVA out; what is billed (to bill, owed, overdue) includes it, as clients are billed."],
    leftOut: [],
};

const quote = (boqId: number, projectId: number, projectTitle: string, kind: "client" | "vo", number: string, title: string,
    revenue: number, clientTotal: number, sentOn: string, daysWaiting: number, chase: boolean): Schemas["PipelineQuoteResponse"] => ({
    boqId, projectId, projectTitle, clientName: null, kind, number, title, revenue, clientTotal, firstSentOn: sentOn, lastSentOn: sentOn, daysWaiting, chase,
});

export const pipeline: Schemas["PipelineResponse"] = {
    today: "2026-12-15",
    dueSoonDays: 30,
    chaseQuoteDays: 21,
    leads: {
        shortlisted: 1, newQualified: 2, deadlineSoon: 1,
        top: [
            { id: 1, organisation: "Jbeil Public School", market: "LB", stage: "tender", label: "qualified_explicit", status: "shortlisted", deadline: "2026-12-27", score: 70, existingClient: false },
            { id: 2, organisation: "Cedars Hotel Group", market: "LB", stage: "planning", label: "qualified_explicit", status: "new", deadline: null, score: 85, existingClient: true },
        ],
    },
    opportunities: { open: 9, research: 3, contacted: 2, meeting: 3, proposal: 1, late: 2, withoutNextStep: 1 },
    businesses: [
        {
            domain: "design",
            quoted: { count: 0, revenue: 0, clientTotal: 0, toChase: 0, items: [] },
            agreed: {
                openProjects: 8, toBill: 30_000, outstanding: 4_200, overdue: 4_200, overdueCount: 2, dueSoon: 0,
                topToBill: [{ projectId: 3, title: "Showroom Hamra", clientName: "Hamra Motors", toBill: 5_000, outstanding: 0, overdue: 0 }],
            },
            unpriced: [],
        },
        {
            domain: "execution",
            quoted: {
                count: 3, revenue: 203_500, clientTotal: 223_850, toChase: 1,
                items: [
                    quote(1, 9, "Faqra Chalet", "client", "BQ-2026-001", "Chalet works", 66_000, 72_600, "2026-11-15", 30, true),
                    quote(2, 10, "Batroun Beach House", "client", "BQ-2026-002", "Beach house works", 132_000, 145_200, "2026-12-10", 5, false),
                    quote(4, 11, "Aley Villa", "vo", "VO-2026-001", "Extra retaining wall", 5_500, 6_050, "2026-12-05", 10, false),
                ],
            },
            agreed: {
                openProjects: 4, toBill: 96_800, outstanding: 0, overdue: 0, overdueCount: 0, dueSoon: 0,
                topToBill: [{ projectId: 11, title: "Aley Villa", clientName: "Aley Family", toBill: 96_800, outstanding: 0, overdue: 0 }],
            },
            unpriced: [{ projectId: 12, title: "Dbayeh Offices", clientName: "Dbayeh Trading" }],
        },
    ],
    totals: { quotedRevenue: 203_500, quotedClientTotal: 223_850, quotesToChase: 1, toBill: 126_800, outstanding: 4_200, overdue: 4_200, dueSoon: 0 },
    basis,
};

/** The same for someone who can't see Lead Search: no leads, no opportunities, and the basis says so. */
export const pipelineWithoutLeads: Schemas["PipelineResponse"] = {
    ...pipeline,
    leads: null,
    opportunities: null,
    basis: { ...basis, leftOut: ["Leads: only people who can see Lead Search get them.", "Opportunities: only people who can see the opportunity board get them."] },
};
