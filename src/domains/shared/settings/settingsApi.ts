import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { http } from "@/api/http";
import { keys, useInvalidate } from "@/api/keys";
import type { Paged, Schemas } from "@/api/types";
import { shownPermissions } from "@/app/permissions/shownDomains";
import { ME_KEY } from "@/app/session/sessionContext";
import { OVERTIME_HOURS } from "@/domains/design/pay/payRules";
import { companyToday } from "@/shared/format/time";

export type DomainSettings = Schemas["DomainSettingsResponse"];
export type CompanySettings = Schemas["CompanySettingsResponse"];
export type WorkingTime = Schemas["WorkingTimeResponse"];
export type WorkingTimePolicy = Schemas["WorkingTimePolicyResponse"];
export type ExchangeRate = Schemas["ExchangeRateResponse"];
export type Team = Schemas["TeamResponse"];
export type UserPermissions = Schemas["UserPermissionsResponse"];
export type MyPermission = Schemas["MyPermissionResponse"];
export type PermissionDefinition = Schemas["PermissionDefinitionResponse"];

/*
 * Settings live in four places in the API: the company's (name, logo, week, currency), the company's
 * working time (hours, break, overtime), each domain's rules (time tracking, projects, notifications)
 * and each domain's billing (terms, numbering, bank details). Saving one refreshes whatever reads it.
 *
 * Each save sends the whole record, built from what is loaded, so what the API answers goes straight into the
 * cache: a second change made right after the first then starts from it rather than undoing it. The rest is
 * refreshed without waiting, so a section's own "saved" runs at once.
 */

/** The domain's time-tracking, project and notification rules, read with useDomainSettings (domain_settings:manage). */
export function useSaveDomainRules(domain: string) {
    const queryClient = useQueryClient();
    const invalidate = useInvalidate();
    return useMutation({
        mutationFn: async (body: Schemas["SaveDomainSettingsRequest"]) => (await http.put<DomainSettings>(`/domain-settings/${domain}`, body)).data,
        onSuccess: (saved) => {
            queryClient.setQueryData(keys.settings.domain(domain), saved);
            void invalidate(keys.projects.all);
        },
    });
}

const companySettingsKey = ["company", "settings"] as const;

/** Name, address, website, week, time format and currency (company_settings:manage). */
export function useSaveCompanySettings() {
    const queryClient = useQueryClient();
    const invalidate = useInvalidate();
    return useMutation({
        mutationFn: async (body: Schemas["UpdateCompanySettingsRequest"]) => (await http.put<CompanySettings>("/company/settings", body)).data,
        onSuccess: (saved) => {
            queryClient.setQueryData(companySettingsKey, saved);
            void invalidate(["company"]);
        },
    });
}

/** Whether Proton may read project files, which sends their content to Anthropic (company_settings:manage). */
export function useSetProtonFiles() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (enabled: boolean) => (await http.put<CompanySettings>("/company/proton-files", { enabled })).data,
        onSuccess: (saved) => queryClient.setQueryData(companySettingsKey, saved),
    });
}

/**
 * Whether daily logs' voice notes are written out in words, which sends each recording to OpenAI
 * (company_settings:manage).
 */
export function useSetVoiceTranscripts() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (enabled: boolean) => (await http.put<CompanySettings>("/company/voice-transcripts", { enabled })).data,
        onSuccess: (saved) => queryClient.setQueryData(companySettingsKey, saved),
    });
}

/** Whether Proton suggests replies in the discussions with clients, for everyone (company_settings:manage). */
export function useSetProtonSuggestions() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (enabled: boolean) => (await http.put<CompanySettings>("/company/proton-suggestions", { enabled })).data,
        onSuccess: (saved) => queryClient.setQueryData(companySettingsKey, saved),
    });
}

/** The person's own choice of whether Proton suggests replies to them. */
export function useSetMyProtonSuggestions() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (enabled: boolean) => (await http.put<Schemas["CurrentUserResponse"]>("/me/proton-suggestions", { enabled })).data,
        onSuccess: (me) => queryClient.setQueryData(ME_KEY, me),
    });
}

/** The person's own choice of whether Proton may ask them if they want to hear something. */
export function useSetMyProtonOffers() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (enabled: boolean) => (await http.put<Schemas["CurrentUserResponse"]>("/me/proton-offers", { enabled })).data,
        onSuccess: (me) => queryClient.setQueryData(ME_KEY, me),
    });
}

/** A new logo from an uploaded file, or null for the ID InDetails mark (company_settings:manage). */
export function useSetLogo() {
    const invalidate = useInvalidate();
    return useMutation({
        mutationFn: async (fileId: number | null) =>
            (fileId == null ? await http.delete<CompanySettings>("/company/logo") : await http.put<CompanySettings>("/company/logo", { fileId })).data,
        onSuccess: () => { void invalidate(["company"]); },
    });
}

/** The app's colours and Proton's orb, for everyone (company_settings:manage). */
export function useSetBranding() {
    const invalidate = useInvalidate();
    return useMutation({
        mutationFn: async (look: Schemas["CompanyBrandingRequest"]) => (await http.put<CompanySettings>("/company/branding", look)).data,
        onSuccess: () => { void invalidate(["company"]); },
    });
}

/** The company's sign-in picture or background mark from an uploaded file, or null to go without (company_settings:manage). */
export function useSetBrandPicture(picture: "sign-in-picture" | "background-mark") {
    const invalidate = useInvalidate();
    return useMutation({
        mutationFn: async (fileId: number | null) =>
            (fileId == null ? await http.delete<CompanySettings>(`/company/${picture}`) : await http.put<CompanySettings>(`/company/${picture}`, { fileId })).data,
        onSuccess: () => { void invalidate(["company"]); },
    });
}

const workingTimeKey = ["company", "working-time"] as const;

/** The company week, break and overtime rate in force, and every version of them. */
/** The working-time policy in force on a day: the newest one from that day or before. */
export function policyOn(wt: WorkingTime | undefined, day: string): WorkingTimePolicy | undefined {
    if (!wt) return undefined;
    return [...wt.policies].sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom)).find((p) => p.effectiveFrom <= day) ?? wt.current;
}

/** The hours a salary's suggested overtime rate divides it by: the overtime threshold in force today, 184 when none is set. */
export function useOvertimeHours() {
    return policyOn(useWorkingTime().data, companyToday())?.overtimeThresholdHours || OVERTIME_HOURS;
}

export function useWorkingTime() {
    return useQuery({
        queryKey: workingTimeKey,
        queryFn: async () => (await http.get<WorkingTime>("/company/working-time")).data,
    });
}

/** A new version of the working time, from a day (working_time:manage). Hours, overtime and pay follow it. */
export function useSetWorkingTime() {
    const queryClient = useQueryClient();
    const invalidate = useInvalidate();
    return useMutation({
        mutationFn: async (body: Schemas["SetWorkingTimeRequest"]) => (await http.post<WorkingTime>("/company/working-time", body)).data,
        onSuccess: (saved) => {
            queryClient.setQueryData(workingTimeKey, saved);
            // hours, overtime and so pay, salaries, schedules and the dashboards all follow the working time
            void invalidate(keys.work.all, keys.employees.all, keys.finance.all, keys.dashboard.all, ["company"]);
        },
    });
}

/** Terms, numbering, bank details and the words on every invoice (billing_settings:manage). */
export function useSaveBillingSettings(domain: string) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (body: Schemas["SaveBillingSettingsRequest"]) =>
            (await http.put<Schemas["BillingSettingsResponse"]>(`/billing-settings/${domain}`, body)).data,
        onSuccess: (saved) => queryClient.setQueryData(["billing-settings", domain], saved),
    });
}

/** Every rate set for a currency, newest first (financial:view). */
export function useExchangeRates(currency: string, enabled: boolean) {
    return useQuery({
        queryKey: ["exchange-rates", currency, "all"],
        queryFn: async () => (await http.get<ExchangeRate[]>("/exchange-rates", { params: { currency } })).data,
        enabled,
    });
}

/** A rate from a day on (exchange_rate:manage). Payments already recorded keep theirs. */
export function useAddExchangeRate() {
    const invalidate = useInvalidate();
    return useMutation({
        mutationFn: async (body: Schemas["AddExchangeRateRequest"]) => (await http.post<ExchangeRate>("/exchange-rates", body)).data,
        onSuccess: () => { void invalidate(["exchange-rates"]); },
    });
}

/** Admins and super admins the viewer can see. */
export function useAdmins(domain: string | null, enabled = true) {
    return useQuery({
        enabled,
        queryKey: [...keys.employees.all, "admins", domain],
        queryFn: async () => {
            const list = async (role: string) =>
                (await http.get<Paged<Schemas["EmployeeSummaryResponse"]>>("/employees", { params: { role, pageSize: 100, ...(domain ? { domain } : {}) } })).data.items;
            const [supers, admins] = await Promise.all([list("super_admin"), list("admin")]);
            return [...supers, ...admins].filter((p) => p.status !== "deactivated");
        },
    });
}

const teamsKey = ["teams"] as const;

export function useSaveTeam() {
    const invalidate = useInvalidate();
    return useMutation({
        mutationFn: async ({ id, name, domain }: { id: number | null; name: string; domain: string }) =>
            (id == null ? await http.post<Team>("/teams", { name, domainCode: domain }) : await http.put<Team>(`/teams/${id}`, { name })).data,
        onSuccess: () => { void invalidate(teamsKey, keys.employees.all); },
    });
}

export function useDeleteTeam() {
    const invalidate = useInvalidate();
    return useMutation({
        mutationFn: async (id: number) => { await http.delete(`/teams/${id}`); },
        // not awaited: the team's row leaves the list on the refresh, and "Team removed" has to run first
        onSuccess: () => { void invalidate(teamsKey, keys.employees.all); },
    });
}

/** Every permission there is, with who holds it by default (permission:manage). */
export function usePermissionCatalog(enabled: boolean) {
    return useQuery({
        queryKey: ["permissions", "catalog"],
        queryFn: async () => shownPermissions((await http.get<PermissionDefinition[]>("/permissions")).data),
        enabled,
        staleTime: 30 * 60_000,
    });
}

/** The signed-in person's permissions and the ones taken away from their role, explained; refreshed with their session's details. */
export function useMyPermissions() {
    return useQuery({
        queryKey: [...ME_KEY, "permissions"],
        queryFn: async () => shownPermissions((await http.get<MyPermission[]>("/me/permissions")).data),
    });
}

/** Someone's permissions: their role's defaults, the overrides on top, and what they hold (permission:manage). */
export function useUserPermissions(userId: number, enabled: boolean) {
    return useQuery({
        queryKey: ["permissions", "user", userId],
        queryFn: async () => (await http.get<UserPermissions>(`/users/${userId}/permissions`)).data,
        enabled,
    });
}

export function useUpdateUserPermissions(userId: number) {
    const invalidate = useInvalidate();
    return useMutation({
        mutationFn: async (changes: Schemas["PermissionChangeRequest"][]) =>
            (await http.put<UserPermissions>(`/users/${userId}/permissions`, { changes })).data,
        onSuccess: () => { void invalidate(["permissions", "user", userId], keys.employees.all); },
    });
}
