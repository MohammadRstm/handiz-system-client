import { lazy, type ComponentType } from "react";

/*
 * Every page is its own chunk, loaded the first time it is opened, so signing in doesn't wait for the whole
 * app. The shell shows a skeleton meanwhile (AppShell's Suspense).
 */

const RELOADED = "hourline-reloaded-for-update";

/**
 * A page's code. If it can't be fetched (usually because a new version went out and the old files are gone),
 * the app reloads once to pick up the new one; a second failure shows the page's error.
 */
export function load<M>(importer: () => Promise<M>, reload = () => window.location.reload()): () => Promise<M> {
    return () => importer().then(
        (m) => { forget(); return m; },
        (error: unknown) => {
            // without session storage (blocked site data) it can't tell a second failure, so it doesn't reload
            if (reloaded() || !remember()) throw error;
            reload();
            return new Promise<M>(() => {});
        },
    );
}

// Session storage throws when the browser blocks site data.
function reloaded() {
    try { return !!sessionStorage.getItem(RELOADED); } catch { return false; }
}
function remember() {
    try { sessionStorage.setItem(RELOADED, "1"); return true; } catch { return false; }
}
function forget() {
    try { sessionStorage.removeItem(RELOADED); } catch { /* nothing to forget */ }
}

const page = <M extends { default: ComponentType }>(importer: () => Promise<M>) => lazy(load(importer));
const named = <M, K extends keyof M>(importer: () => Promise<M>, name: K) =>
    lazy(() => load(importer)().then((m) => ({ default: m[name] as ComponentType })));

export const ClientPage = page(() => import("@/domains/shared/clients/ClientPage"));
export const ClientsPage = page(() => import("@/domains/shared/clients/ClientsPage"));
export const MeetingsPage = named(() => import("@/domains/shared/meetings/Meetings"), "MeetingsPage");
export const LogHoursPage = named(() => import("@/domains/design/work/EmployeeHome"), "LogHoursPage");
export const CalendarPage = named(() => import("@/domains/shared/meetings/CalendarPage"), "CalendarPage");
export const AssignedRequirementsPage = named(() => import("@/domains/shared/requirements/AssignedRequirementsPage"), "AssignedRequirementsPage");
export const NotLoggingPage = page(() => import("@/domains/design/dashboard/NotLoggingPage"));
export const WorkloadPage = page(() => import("@/domains/shared/workload/WorkloadPage"));
export const HandedOutPage = page(() => import("@/domains/shared/requirements/HandedOutPage"));
export const ProjectRoute = page(() => import("@/domains/shared/projects/ProjectRoute"));
export const ProjectsPage = page(() => import("@/domains/shared/projects/ProjectsPage"));
export const MyWorkRoute = page(() => import("@/domains/shared/requirements/MyWorkRoute"));
export const DailyLogPage = named(() => import("@/domains/execution/staff/StaffPages"), "DailyLogPage");
export const MySitesPage = named(() => import("@/domains/execution/staff/StaffPages"), "MySitesPage");
export const SupplierOrdersPage = named(() => import("@/domains/execution/orders/SupplierOrdersPage"), "SupplierOrdersPage");
export const SupplierOrderPage = named(() => import("@/domains/execution/orders/SupplierOrderEditor"), "SupplierOrderPage");
export const SiteLogsPage = named(() => import("@/domains/execution/staff/StaffPages"), "SiteLogsPage");
export const BoqSitesPage = page(() => import("@/domains/execution/boqs/BoqSitesPage"));
export const BoqSitePage = page(() => import("@/domains/execution/boqs/BoqSitePage"));
export const PocketPage = page(() => import("@/domains/execution/pocket/PocketPage"));
export const SettingsPage = page(() => import("@/domains/shared/settings/SettingsPage"));
export const CompanySettingsPage = named(() => import("@/domains/shared/settings/SettingsPage"), "CompanySettingsPage");
export const WebsiteSettingsPage = named(() => import("@/domains/shared/settings/SettingsPage"), "WebsiteSettingsPage");
export const SocialSettingsPage = named(() => import("@/domains/shared/settings/SettingsPage"), "SocialSettingsPage");
export const TalentSettingsPage = named(() => import("@/domains/shared/settings/SettingsPage"), "TalentSettingsPage");
export const CompanyProfilePage = page(() => import("@/domains/company/profile/CompanyProfilePage"));
export const MySalaryAdvancesPage = page(() => import("@/domains/company/salaries/MySalaryAdvancesPage"));
export const CompanyExpensesPage = page(() => import("@/domains/company/CompanyExpensesPage"));
export const CompanyOverviewPage = page(() => import("@/domains/company/CompanyOverviewPage"));
export const CompanyCalendarPage = page(() => import("@/domains/company/calendar/CompanyCalendarPage"));
export const CompanyReportsPage = page(() => import("@/domains/company/reports/CompanyReportsPage"));
export const ProjectPayPage = page(() => import("@/domains/company/projectPay/ProjectPayPage"));
export const SalariesPage = page(() => import("@/domains/company/salaries/SalariesPage"));
export const SchedulesPage = page(() => import("@/domains/company/schedules/SchedulesPage"));
export const TimeOffPage = page(() => import("@/domains/design/timeOff/TimeOffPage"));
export const CompanyTimeOffPage = page(() => import("@/domains/company/timeOff/CompanyTimeOffPage"));
export const ProtonBudgetPage = page(() => import("@/domains/company/proton/ProtonBudgetPage"));
export const HiggsfieldBudgetPage = page(() => import("@/domains/company/higgsfield/HiggsfieldBudgetPage"));
const website = () => import("@/domains/website/WebsitePage");
export const WebsiteProjectsPage = named(website, "WebsiteProjectsPage");
export const WebsiteServicesPage = named(website, "WebsiteServicesPage");
export const WebsiteLocationsPage = named(website, "WebsiteLocationsPage");
export const WebsiteContactPage = named(website, "WebsiteContactPage");
export const WebsiteSitePage = named(website, "WebsiteSitePage");
export const WebsiteStaffPage = named(website, "WebsiteStaffPage");
// its charts and tables are a chunk of their own, loaded only by those who open it
export const WebsiteAnalyticsPage = page(() => import("@/domains/website/analytics/WebsiteAnalyticsPage"));
export const LeadSearchLeadPage = page(() => import("@/domains/leads/leads/LeadPage"));
export const LeadSearchLeadsPage = page(() => import("@/domains/leads/leads/LeadsPage"));
export const LeadSearchSearchesPage = page(() => import("@/domains/leads/searches/SearchesPage"));
export const LeadSearchSetupPage = page(() => import("@/domains/leads/setup/SetupPage"));
export const SocialAccountsPage = page(() => import("@/domains/social/SocialAccountsPage"));
export const SocialAdPage = page(() => import("@/domains/social/ads/AdCampaignPage"));
export const SocialAdsPage = page(() => import("@/domains/social/ads/AdsPage"));
export const SocialAnalyticsPage = page(() => import("@/domains/social/analytics/SocialAnalyticsPage"));
export const SocialCalendarPage = page(() => import("@/domains/social/calendar/CalendarPage"));
export const SocialCampaignPage = page(() => import("@/domains/social/campaigns/CampaignPage"));
export const SocialCampaignsPage = page(() => import("@/domains/social/campaigns/CampaignsPage"));
export const SocialEnquiriesPage = page(() => import("@/domains/social/enquiries/EnquiriesPage"));
export const SocialLeadsPage = page(() => import("@/domains/social/leads/LeadsPage"));
export const SocialLibraryPage = page(() => import("@/domains/social/library/LibraryPage"));
export const SocialPostPage = page(() => import("@/domains/social/posts/PostPage"));
export const SocialPostsPage = page(() => import("@/domains/social/posts/PostsPage"));
export const SocialStaffPage = page(() => import("@/domains/social/SocialStaffPage"));
export const TalentApplicantsPage = page(() => import("@/domains/talent/applicants/ApplicantsPage"));
export const TalentJobPage = page(() => import("@/domains/talent/jobs/JobPage"));
export const TalentJobsPage = page(() => import("@/domains/talent/jobs/JobsPage"));
export const TalentStaffPage = page(() => import("@/domains/talent/TalentStaffPage"));
export const MessagesPage = page(() => import("@/domains/shared/messages/MessagesPage"));
export const ProtonPage = page(() => import("@/domains/shared/proton/ProtonPage"));
export const NotificationsPage = page(() => import("@/domains/shared/notifications/NotificationsPage"));
export const HelpPage = page(() => import("@/domains/shared/help/HelpPage"));
export const ActivityPage = page(() => import("@/domains/design/activity/ActivityPage"));
export const OverviewRoute = page(() => import("@/domains/design/dashboard/OverviewPage"));
export const FinancialsRoute = page(() => import("@/domains/design/financials/FinancialsPage"));
export const PeoplePage = page(() => import("@/domains/design/people/PeoplePage"));
export const PersonProfilePage = named(() => import("@/domains/design/people/ProfilePage"), "PersonProfilePage");
export const MyProfilePage = named(() => import("@/domains/design/people/ProfilePage"), "MyProfilePage");
export const PushOpener = page(() => import("@/app/pwa/PushOpener"));
export const ReportsPage = page(() => import("@/domains/design/reports/ReportsPage"));
export const KitGallery = import.meta.env.DEV ? page(() => import("@/app/pages/KitGallery")) : () => null;
// the preview of what a project's client would get, in a browser tab of its own, outside the shell
export const PortalPreviewPage = page(() => import("@/domains/design/projects/portal/PortalPreviewPage"));

// signed-out pages: someone signed in never needs them
export const SignInPage = page(() => import("@/auth/SignInPage"));
export const ForgotPasswordPage = page(() => import("@/auth/ForgotPasswordPage"));
export const ResetPasswordPage = page(() => import("@/auth/ResetPasswordPage"));
export const AcceptInvitationPage = page(() => import("@/auth/AcceptInvitationPage"));
export const ChangePasswordPage = page(() => import("@/auth/ChangePasswordPage"));
// development only, and not in the tests (no API there): the sign-in page's picker that signs in as any account
// without its password. A production build leaves it out, as it does the API's endpoints for it.
export const DevAccountPicker = import.meta.env.DEV && import.meta.env.MODE !== "test" ? page(() => import("@/auth/DevAccountPicker")) : null;
// the same picker on the public demo server (the API's docs/demo.md), behind its access code: loaded only there
// lazy(load(...)) rather than page(): page() types every page as taking no props, and this one takes the demo's
export const DemoAccountPicker = lazy(load(() => import("@/auth/DevAccountPicker")));

// the client portal: its own pages and session, apart from the staff app
export const PortalRoot = page(() => import("@/portal/PortalRoot"));
export const PortalSignInPage = page(() => import("@/portal/pages/PortalSignInPage"));
export const PortalInvitePage = page(() => import("@/portal/pages/PortalInvitePage"));
export const PortalForgotPasswordPage = page(() => import("@/portal/pages/PortalForgotPasswordPage"));
export const PortalResetPasswordPage = page(() => import("@/portal/pages/PortalResetPasswordPage"));
export const PortalHomePage = page(() => import("@/portal/pages/PortalHomePage"));
export const PortalProjectPage = page(() => import("@/portal/pages/PortalProjectPage"));
export const RequirePortalSession = page(() => import("@/portal/RequirePortalSession"));
