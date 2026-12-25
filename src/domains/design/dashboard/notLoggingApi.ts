import { useMutation, useQuery } from "@tanstack/react-query";
import { http } from "@/api/http";
import { keys, useInvalidate } from "@/api/keys";
import type { Schemas } from "@/api/types";

/** Someone on the list; their minutes are null for whoever may not see everyone's work (work_entry:view_all). */
export type NotLoggingPerson = Schemas["NotLoggingPersonResponse"];
/** The list for this week, which starts on the day the company sets. */
export type NotLogging = Schemas["NotLoggingResponse"];
export type RemindersSent = Schemas["HoursRemindersResponse"];

/** The employees who have logged nothing this week, by name (report:view). */
export function useNotLogging() {
    return useQuery({
        queryKey: keys.dashboard.notLogging,
        queryFn: async () => (await http.get<NotLogging>("/reports/not-logging")).data,
    });
}

/** Asks one employee to log their hours; once a day each. A refused one (already reminded, or logged since) refreshes the list too. */
export function useRemind() {
    const invalidate = useInvalidate();
    return useMutation({
        mutationFn: async (userId: number) => (await http.post<RemindersSent>(`/reports/not-logging/${userId}/reminder`)).data,
        onSettled: () => invalidate(keys.dashboard.notLogging),
    });
}

/** Asks everyone on the list who hasn't been reminded today. */
export function useRemindAll() {
    const invalidate = useInvalidate();
    return useMutation({
        mutationFn: async () => (await http.post<RemindersSent>("/reports/not-logging/reminders")).data,
        onSettled: () => invalidate(keys.dashboard.notLogging),
    });
}
