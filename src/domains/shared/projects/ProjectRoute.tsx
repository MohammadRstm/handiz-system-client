import { P } from "@/app/permissions/codes";
import type { Domain } from "@/app/permissions/permissions";
import { usePermissions } from "@/app/permissions/usePermissions";
import { useDomain } from "@/app/routing/domainContext";
import { DesignAnalytics, DesignContributors, DesignFinancials, DesignProgress } from "../../design/projects/DesignOverview";
import BoaTab from "../../design/boa/BoaTab";
import ClientPortalTab from "../../design/projects/portal/ClientPortalTab";
import ProjectFilesTab from "../../design/projects/portal/ProjectFilesTab";
import ProjectHistoryTab from "../../design/projects/history/ProjectHistoryTab";
import DesignVosTab from "../../design/projects/vos/DesignVosTab";
import { PlannedHoursPanel } from "../../design/projects/departments/PlannedHours";
import { LogWorkAction, MyProjectWork, MyTeamLine } from "../../design/work/MyProjectWork";
import { ExecutionFinancials, SiteTeamLine } from "../../execution/projects/ExecutionOverview";
import BillingBand from "../billing/BillingBand";
import ProjectPayments from "../billing/ProjectPayments";
import ProjectPage, { type ProjectPanels } from "./ProjectPage";
import type { Project } from "./projectsApi";

/** Each domain's parts of a project page. Execution sites have no work timeline: nobody logs hours on them. */
const PANELS: Record<Domain, ProjectPanels> = {
    design: {
        overview: (project) => <DesignProjectOverview project={project} />,
        // the Overview is someone's own work; those who see money or everyone's work have their own tabs instead
        hasOverview: (p) => p.has(P.WORK_ENTRY_VIEW_OWN) || (!p.has(P.FINANCIAL_VIEW) && !p.has(P.WORK_ENTRY_VIEW_ALL)),
        financials: (project) => <DesignFinancials project={project} />,
        // what the client was asked and paid, apart from the profit: the invoices, then each payment under them
        payments: (project) => <><BillingBand project={project} spot="project_invoices" /><ProjectPayments project={project} spot="project_payments_received" /></>,
        vos: (project) => <DesignVosTab project={project} />,
        analytics: (project) => <DesignAnalytics project={project} />,
        contributors: (project) => <DesignContributors project={project} />,
        files: (project) => <ProjectFilesTab project={project} />,
        portal: (project) => <ClientPortalTab project={project} />,
        boa: (project) => <BoaTab project={project} />,
        timeline: (project) => <ProjectHistoryTab project={project} />,
        actions: (project) => <LogWorkAction project={project} />,
        meta: (project) => <MyTeamLine project={project} />,
    },
    execution: {
        // everything a site shows is a part of its Financials tab, open to everyone who sees the site, each part by permission
        overview: () => null,
        hasOverview: () => false,
        financials: (project) => <ExecutionFinancials project={project} />,
        financialsForAll: true,
        movedTabs: { overview: "expenses", boqs: "boqs", supervision: "supervision" },
        meta: (project) => <SiteTeamLine project={project} />,
    },
};

/** A project page with its domain's panels. */
export default function ProjectRoute() {
    return <ProjectPage panels={PANELS[useDomain()]} />;
}

/**
 * A Design project's Overview: the person's own work on it, or its progress for someone who sees nobody's work, then
 * its departments' planned hours (whoever sees the money has them on the Financials tab instead).
 */
function DesignProjectOverview({ project }: { project: Project }) {
    const permissions = usePermissions();
    return (
        <>
            {permissions.has(P.WORK_ENTRY_VIEW_OWN) ? <MyProjectWork project={project} /> : <DesignProgress project={project} />}
            {!permissions.has(P.FINANCIAL_VIEW) && <PlannedHoursPanel project={project} />}
        </>
    );
}
