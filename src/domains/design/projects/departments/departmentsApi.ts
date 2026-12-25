import { useMutation, useQuery } from "@tanstack/react-query";
import { http } from "@/api/http";
import { keys, useInvalidate } from "@/api/keys";
import type { Schemas } from "@/api/types";

/**
 * A department's planned hours. Hand-written: the API's master has neither these fields nor /departments/plan, so it
 * never sends them. They follow ID's MR-Planned-Hours branch; use the generated types once the API has it.
 */
export type DepartmentPlan = { plannedMinutes?: number | null; loggedMinutes?: number | null; progress?: number | null };
export type SetDepartmentPlan = { departments?: { teamId: number; plannedHours: number | null }[] };

export type ProjectDepartment = Schemas["ProjectDepartmentResponse"] & DepartmentPlan;
export type ProjectDepartments = Omit<Schemas["ProjectDepartmentsResponse"], "departments"> & { departments: ProjectDepartment[] };
export type DepartmentMoney = Schemas["DepartmentMoneyResponse"];
export type DepartmentChange = Schemas["ProjectDepartmentChangeResponse"];

/** The name of a project worked on by every Design department (two or more). */
export const FULL_FILE = "Full file";

/** Whether the chosen departments are every Design department: the project is then a full file. */
export function isFullFile(chosen: number[], all: { id: number }[]) {
    return chosen.length >= 2 && all.every((d) => chosen.includes(d.id));
}

/** A share as a percentage, to two places when it has them: 0.3334 is "33.34%". */
export function sharePct(share: number) {
    return `${Number((share * 100).toFixed(2))}%`;
}

/** The most hours a department can be planned, as the API allows. */
export const PLANNED_HOURS_MAX = 100_000;

/** A department's planned minutes as hours for its field, to two places: 2410 is "40.17"; none is empty. */
export const plannedHoursText = (minutes: number | null | undefined) => (minutes == null ? "" : String(Number((minutes / 60).toFixed(2))));

/** What's wrong with planned hours as typed, or nothing; empty is fine (it clears the plan). */
export function plannedHoursError(text: string): string | false {
    const t = text.trim();
    if (!t) return false;
    const hours = Number(t);
    if (!/^(\d+\.?\d*|\.\d+)$/.test(t) || hours <= 0) return "Enter hours above 0, or leave it empty for no plan.";
    if (hours > PLANNED_HOURS_MAX) return `At most ${PLANNED_HOURS_MAX.toLocaleString("en-US")} hours.`;
    if (/\.\d{3,}$/.test(t)) return "At most two decimal places.";
    return false;
}

const departmentsKey = (projectId: number) => [...keys.projects.detail(projectId), "departments"] as const;

/**
 * A Design project's departments with their planned hours; their hours logged and progress for whoever sees the money
 * or everyone's hours (financial:view, work_entry:view_all), their shares and money only for whoever sees the money.
 */
export function useProjectDepartments(projectId: number, enabled = true) {
    return useQuery({
        queryKey: departmentsKey(projectId),
        queryFn: async () => (await http.get<ProjectDepartments>(`/projects/${projectId}/departments`)).data,
        enabled,
    });
}

/** Every change of the split, newest first (financial:view). */
export function useDepartmentHistory(projectId: number, enabled = true) {
    return useQuery({
        queryKey: [...departmentsKey(projectId), "history"],
        queryFn: async () => (await http.get<DepartmentChange[]>(`/projects/${projectId}/departments/history`)).data,
        enabled,
    });
}

/** A change of departments moves the project, its money, and the work let through: everything built on them follows. */
function useDepartmentsChanged() {
    const invalidate = useInvalidate();
    return () => { void invalidate(keys.projects.all, keys.work.all, keys.finance.all, keys.activity.all, keys.dashboard.all); };
}

export type VoMoneyMove = Schemas["VoMoneyMoveRequest"];

/** An amount split equally, to the cent: what rounding leaves goes to the first ones, so the parts add up exactly. */
export function splitEqually(total: number, count: number): number[] {
    if (count === 0) return [];
    const cents = Math.round(total * 100);
    const each = Math.trunc(cents / count);
    const left = cents - each * count;
    return Array.from({ length: count }, (_, i) => (each + (i < Math.abs(left) ? Math.sign(left) : 0)) / 100);
}

/**
 * Sets the departments (project:edit): the shares go back to equal, and hours waiting for an added one go through. A
 * removed department's money from applied variation orders goes to the departments staying, as voMoney says
 * (financial:write).
 */
export function useSetDepartments(projectId: number) {
    const changed = useDepartmentsChanged();
    return useMutation({
        mutationFn: async ({ departmentIds, voMoney = [] }: { departmentIds: number[]; voMoney?: VoMoneyMove[] }) =>
            (await http.put<ProjectDepartments>(`/projects/${projectId}/departments`, { departmentIds, voMoney })).data,
        onSuccess: changed,
    });
}

/** Sets each department's share, adding up to 1, with why (financial:write). */
export function useSetShares(projectId: number) {
    const changed = useDepartmentsChanged();
    return useMutation({
        mutationFn: async (body: Schemas["SetDepartmentSharesRequest"]) =>
            (await http.put<ProjectDepartments>(`/projects/${projectId}/departments/shares`, body)).data,
        onSuccess: changed,
    });
}

/**
 * Plans the hours of some of a Design project's departments (project:edit); the ones left out keep theirs and null
 * clears one. The departments, the project's insights and the feed follow.
 */
export function useSetDepartmentPlan(projectId: number) {
    const invalidate = useInvalidate();
    return useMutation({
        mutationFn: async (body: SetDepartmentPlan) =>
            (await http.put<ProjectDepartments>(`/projects/${projectId}/departments/plan`, body)).data,
        onSuccess: () => { void invalidate(departmentsKey(projectId), keys.projects.insights(projectId), keys.activity.all); },
    });
}
