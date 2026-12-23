import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { http } from "@/api/http";
import { keys, useInvalidate } from "@/api/keys";
import type { Paged, Schemas } from "@/api/types";

/*
 * Supplier orders (the API's docs/execution.md, "Supplier orders"): orders Execution employees write to suppliers,
 * kept under an Execution project and apart from its money. The shapes are the API's (schema.d.ts).
 */

/** An order is in one currency or the other; the API's document types it as a string. */
export type Currency = "USD" | "LBP";
export type ColumnKind = Schemas["SupplierOrderColumnKind"];
export type Direction = Schemas["TextDirection"];

export type OrderField = Schemas["SupplierOrderField"];
export type OrderColumn = Schemas["SupplierOrderColumn"];
/** The quantity, unit price, discount (percent) and amount are typed; the free columns' values are in `cells`, by column id. */
export type OrderRow = Schemas["SupplierOrderRow"];
export type OrderContent = Schemas["SupplierOrderContent"];
/**
 * How the project looks (its tile, or its photo) comes with it from the API's MR-Supplier-Order-No-Supplier on; until
 * schema.d.ts is regenerated from it, those fields are added here.
 */
export type OrderProject = Schemas["SupplierOrderProjectResponse"] & { icon?: string | null; tint?: string | null; photoFileId?: number | null };
export type OrderTotals = Schemas["SupplierOrderTotalsResponse"];
export type SupplierOrder = Schemas["SupplierOrderResponse"];
/** An order in the list; `lastEdited` marks the most recently changed of its project's orders the caller sees. */
export type SupplierOrderSummary = Omit<Schemas["SupplierOrderSummaryResponse"], "project"> & { project: OrderProject };
export type SaveSupplierOrder = Schemas["SaveSupplierOrderRequest"];
export type OrderFilters = { projectId?: number | null; search?: string; page?: number; pageSize?: number };

export function useSupplierOrders(filters: OrderFilters) {
    const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v != null && v !== ""));
    return useQuery({
        queryKey: keys.supplierOrders.list(params),
        queryFn: async () => (await http.get<Paged<SupplierOrderSummary>>("/supplier-orders", { params })).data,
        placeholderData: keepPreviousData,
    });
}

/** Execution's projects, newest first; only open ones take new orders. */
export function useOrderProjects() {
    return useQuery({
        queryKey: keys.supplierOrders.projects(),
        queryFn: async () => (await http.get<OrderProject[]>("/supplier-orders/projects")).data,
    });
}

export function useSupplierOrder(id: number) {
    return useQuery({
        queryKey: keys.supplierOrders.detail(id),
        queryFn: async () => (await http.get<SupplierOrder>(`/supplier-orders/${id}`)).data,
    });
}

/** The company's LBP rate in force on a day, for showing an order's other currency as it is typed. */
export function useLbpRate(date: string) {
    return useQuery({
        queryKey: keys.supplierOrders.rate(date),
        queryFn: async () => (await http.get<Schemas["SupplierOrderRateResponse"]>("/supplier-orders/rate", { params: { date } })).data,
        enabled: /^\d{4}-\d{2}-\d{2}$/.test(date),
        staleTime: 5 * 60_000,
    });
}

export function useCreateSupplierOrder() {
    const invalidate = useInvalidate();
    return useMutation({
        mutationFn: async ({ projectId, ...body }: { projectId: number } & Schemas["CreateSupplierOrderRequest"]) =>
            (await http.post<SupplierOrder>(`/projects/${projectId}/supplier-orders`, body)).data,
        onSuccess: () => { void invalidate(keys.supplierOrders.all); },
    });
}

export function useSaveSupplierOrder(id: number) {
    const invalidate = useInvalidate();
    return useMutation({
        mutationFn: async (body: SaveSupplierOrder) => (await http.put<SupplierOrder>(`/supplier-orders/${id}`, body)).data,
        onSuccess: () => { void invalidate(keys.supplierOrders.all); },
    });
}

export function useDuplicateSupplierOrder() {
    const invalidate = useInvalidate();
    return useMutation({
        mutationFn: async (id: number) => (await http.post<SupplierOrder>(`/supplier-orders/${id}/duplicate`)).data,
        onSuccess: () => { void invalidate(keys.supplierOrders.all); },
    });
}

export function useDeleteSupplierOrder() {
    const invalidate = useInvalidate();
    return useMutation({
        mutationFn: async (id: number) => { await http.delete(`/supplier-orders/${id}`); },
        onSuccess: () => { void invalidate(keys.supplierOrders.all); },
    });
}

export const orderPdfUrl = (id: number) => `/supplier-orders/${id}/pdf`;
