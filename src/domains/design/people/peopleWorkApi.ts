import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { http } from "@/api/http";
import { keys, useInvalidate } from "@/api/keys";
import type { AuthResponse, Paged, Schemas } from "@/api/types";
import { ME_KEY } from "@/app/session/sessionContext";
import { useSession } from "@/app/session/useSession";
import type { WorkSummary } from "../work/workApi";

/* People and their profiles: the list with each person's work, one person, and changing them. */

export type PersonWork = Schemas["PersonWorkResponse"];
export type Employee = Schemas["EmployeeResponse"];
export type Team = Schemas["TeamResponse"];
export type Pay = Schemas["PayResponse"];

/** Everyone's week, quarter and totals, with focus and cost (work_entry:view_all). */
export function usePeopleWork(enabled = true) {
    return useQuery({
        queryKey: [...keys.employees.all, "work"],
        queryFn: async () => (await http.get<PersonWork[]>("/work/people")).data,
        enabled,
    });
}

export function useEmployee(userId: number, enabled = true) {
    return useQuery({
        queryKey: [...keys.employees.all, "detail", userId],
        queryFn: async () => (await http.get<Employee>(`/employees/${userId}`)).data,
        enabled,
    });
}

/** A person's work totals: the signed-in person's own, or someone else's (work_entry:view_all). */
export function usePersonWorkSummary(userId: number | null) {
    return useQuery({
        queryKey: userId == null ? keys.work.summary({}) : [...keys.employees.all, "work-summary", userId],
        queryFn: async () => (await http.get<WorkSummary>(userId == null ? "/me/work-summary" : `/employees/${userId}/work-summary`)).data,
    });
}

/** Their newest entries, a page at a time; with a day, only that day's. */
export function usePersonEntries(userId: number | null, page = 1, pageSize = 10, day: string | null = null) {
    const range = day ? { from: day, to: day } : {};
    return useQuery({
        queryKey: userId == null ? keys.work.entries({ page, pageSize, ...range }) : [...keys.employees.all, "entries", userId, page, pageSize, day],
        queryFn: async () => (await http.get<Paged<Schemas["WorkEntryResponse"]>>(userId == null ? "/me/work-entries" : "/work-entries",
            { params: userId == null ? { page, pageSize, ...range } : { userId, page, pageSize, ...range } })).data,
        placeholderData: keepPreviousData,
    });
}

/** Their labour cost, all time, this quarter and by project (financial:view). */
export function useLabourCost(userId: number, enabled: boolean) {
    return useQuery({
        queryKey: [...keys.employees.all, "labour-cost", userId],
        queryFn: async () => (await http.get<Schemas["EmployeeLabourCostResponse"]>(`/employees/${userId}/labour-cost`)).data,
        enabled,
    });
}

/** Their pay history, newest last (employee:pay_manage). */
export function usePayHistory(userId: number, enabled: boolean) {
    return useQuery({
        queryKey: [...keys.employees.all, "pay", userId],
        queryFn: async () => (await http.get<Pay[]>(`/employees/${userId}/pay`)).data,
        enabled,
    });
}

/** Someone else's hours balance (salary:view). */
export function usePersonHours(userId: number, enabled: boolean) {
    return useQuery({
        queryKey: [...keys.employees.all, "hours", userId],
        queryFn: async () => (await http.get<Schemas["MyHoursResponse"]>(`/employees/${userId}/hours`, { params: { page: 1 } })).data,
        enabled,
    });
}

/** The teams of a domain. */
export function useTeams(domain: string, enabled = true) {
    return useQuery({
        queryKey: ["teams", domain],
        queryFn: async () => (await http.get<Team[]>("/teams")).data.filter((t) => t.domain === domain),
        enabled,
        staleTime: 5 * 60_000,
    });
}

function usePeopleChanged() {
    const invalidate = useInvalidate();
    return () => { void invalidate(keys.employees.all, ME_KEY, keys.work.all); };
}

export function useInvite() {
    const changed = usePeopleChanged();
    return useMutation({
        mutationFn: async (body: Schemas["CreateInvitationRequest"]) => (await http.post<Schemas["InvitationResponse"]>("/invitations", body)).data,
        onSuccess: changed,
    });
}

export function useUpdateEmployee(userId: number) {
    const changed = usePeopleChanged();
    return useMutation({
        mutationFn: async (body: Schemas["UpdateEmployeeRequest"]) => (await http.put<Employee>(`/employees/${userId}`, body)).data,
        onSuccess: changed,
    });
}

/** Someone's place in the company changed: their lists, chats, salaries and schedules follow. */
function useAccountChanged() {
    const invalidate = useInvalidate();
    // not awaited: the dialog closes and says so at once, and the page follows as the lists reload
    return () => { void invalidate(keys.employees.all, ME_KEY, keys.work.all, ["company"], ["messages"], ["teams"]); };
}

/** Adds a support staff member (a cleaner, a driver): no account, a fixed salary from the day they start. Super admins only. */
export function useAddSupportStaff() {
    const changed = useAccountChanged();
    return useMutation({
        mutationFn: async (body: { firstName: string; lastName: string; position?: string; phone?: string; startedOn: string; amount: number; currency: string }) =>
            (await http.post<Employee>("/employees/support-staff", body)).data,
        onSuccess: changed,
    });
}

/** Ends their employment on their last working day and blocks sign-in; their history stays (employee:manage). */
export function useDeactivate(userId: number) {
    const changed = useAccountChanged();
    return useMutation({
        mutationFn: async (lastWorkingDay: string | null) => (await http.post<Employee>(`/employees/${userId}/deactivate`, { lastWorkingDay })).data,
        onSuccess: changed,
    });
}

/** Active again (a new period of employment), or invited again if they never signed up (employee:manage). */
export function useReactivate(userId: number) {
    const changed = useAccountChanged();
    return useMutation({
        mutationFn: async (payGap: boolean | null) => (await http.post<Employee>(`/employees/${userId}/reactivate`, payGap == null ? {} : { payGap })).data,
        onSuccess: changed,
    });
}

/**
 * Signs them out everywhere at once and keeps them out, password or not, until a super admin restores their
 * sign-in: for an account someone else may be using (super admins only).
 */
export function useEndSessions(userId: number) {
    const changed = useAccountChanged();
    return useMutation({
        mutationFn: async () => (await http.post<Employee>(`/employees/${userId}/sessions/end`)).data,
        onSuccess: changed,
    });
}

/** Lets them sign in again; sessions from before stay ended (super admins only). */
export function useRestoreSignIn(userId: number) {
    const changed = useAccountChanged();
    return useMutation({
        mutationFn: async () => (await http.post<Employee>(`/employees/${userId}/sessions/restore`)).data,
        onSuccess: changed,
    });
}

/** A new role; their personal permission changes are cleared (employee:manage). */
export function useChangeRole(userId: number) {
    const changed = useAccountChanged();
    return useMutation({
        mutationFn: async (body: Schemas["ChangeRoleRequest"]) => (await http.put<Employee>(`/employees/${userId}/role`, body)).data,
        onSuccess: changed,
    });
}

/** Moves them to the other business, into one of its teams or none (employee:manage). */
export function useMoveEmployee(userId: number) {
    const changed = useAccountChanged();
    return useMutation({
        mutationFn: async (body: Schemas["MoveEmployeeRequest"]) => (await http.put<Employee>(`/employees/${userId}/domain`, body)).data,
        onSuccess: changed,
    });
}

/** Emails a fresh sign-up link; the old one stops working (employee:invite). */
export function useResendInvitation(userId: number) {
    return useMutation({
        mutationFn: async () => (await http.post<Schemas["InvitationResponse"]>(`/invitations/${userId}/resend`)).data,
    });
}

export function useUpdateMyProfile() {
    const changed = usePeopleChanged();
    return useMutation({
        mutationFn: async (body: Schemas["UpdateMyProfileRequest"]) => (await http.put(`/me/profile`, body)).data,
        onSuccess: changed,
    });
}

/** Someone's new sign-in address (super admins): their sessions end; someone invited is invited again there. */
export function useChangeEmail(userId: number) {
    const changed = usePeopleChanged();
    return useMutation({
        mutationFn: async (body: Schemas["ChangeEmailRequest"]) => (await http.put<Employee>(`/employees/${userId}/email`, body)).data,
        onSuccess: changed,
    });
}

/** A super admin's own new sign-in address, with their password. The answer is a new session, taken on here. */
export function useChangeMyEmail() {
    const { adopt } = useSession();
    const changed = usePeopleChanged();
    return useMutation({
        mutationFn: async (body: Schemas["ChangeMyEmailRequest"]) => (await http.post<AuthResponse>("/auth/change-email", body)).data,
        onSuccess: (auth) => {
            adopt(auth);
            changed();
        },
    });
}

/** Sets or removes a photo: the person's own (`me`), or someone's (employee:manage). */
export function useSetPhoto(userId: number | "me") {
    const changed = usePeopleChanged();
    const path = userId === "me" ? "/me/photo" : `/employees/${userId}/photo`;
    return useMutation({
        mutationFn: async (fileId: number | null) => (fileId == null ? await http.delete(path) : await http.put(path, { fileId })).data,
        onSuccess: changed,
    });
}

/** What a pay change would do, without making it: the API makes it, measures it and rolls it back. */
export function usePreviewPay(userId: number) {
    return useMutation({
        mutationFn: async (body: Schemas["ChangePayRequest"]) =>
            (await http.post<Schemas["PayPreviewResponse"]>(`/employees/${userId}/pay/preview`, body)).data,
    });
}

export function useChangePay(userId: number) {
    const changed = usePeopleChanged();
    const invalidate = useInvalidate();
    return useMutation({
        mutationFn: async (body: Schemas["ChangePayRequest"]) => (await http.post<Pay>(`/employees/${userId}/pay`, body)).data,
        onSuccess: () => {
            changed();
            // pay from a past day re-costs the hours already logged, so every money figure follows
            void invalidate(keys.projects.all, keys.finance.all, keys.dashboard.all, keys.clients.all, ["company"]);
        },
    });
}
