import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { http } from "@/api/http";
import { keys, useInvalidate } from "@/api/keys";
import type { Paged } from "@/api/types";

/*
 * Supplier orders (the API's docs/execution.md, "Supplier orders"): orders Execution employees write to suppliers,
 * kept under an Execution project and apart from its money.
 *
 * These shapes follow the API's SupplierOrder* DTOs. They are typed here until `npm run api:types` is run against an
 * API that has the endpoints; then they can come from Schemas instead.
 */

export type Currency = "USD" | "LBP";
export type ColumnKind = "text" | "number" | "quantity" | "unit_price" | "discount" | "amount";
export type Direction = "auto" | "rtl" | "ltr";

export type OrderField = { labelAr: string | null; labelEn: string | null; value: string | null; direction: Direction };
export type OrderColumn = { id: string; kind: ColumnKind; labelAr: string | null; labelEn: string | null; direction: Direction; width: number };
export type OrderRow = {
    quantity: number | null;
    unitPrice: number | null;
    /** In percent, 0 to 100. */
    discount: number | null;
    amount: number | null;
    /** The free columns' values, by column id. */
    cells: Record<string, string | null>;
};
export type OrderContent = { fields: OrderField[]; columns: OrderColumn[]; rows: OrderRow[]; tax: number; discount: number; note: string | null };

export type OrderProject = { id: number; title: string; code: string; location: string | null; status: string; isOpen: boolean };
export type PersonRef = { id: number; name: string };

export type OrderTotals = {
    rows: number;
    /** The quantities added up. */
    itemCount: number;
    sum: number;
    tax: number;
    discount: number;
    total: number;
    otherCurrency: Currency;
    /** The total in the other currency at the company's rate on the order's date; null without a rate. */
    otherTotal: number | null;
    lbpPerUsd: number | null;
    rateFrom: string | null;
};

export type SupplierOrder = {
    id: number;
    number: string;
    supplierName: string;
    currency: Currency;
    orderDate: string;
    content: OrderContent;
    totals: OrderTotals;
    amountInWords: { arabic: string; english: string };
    project: OrderProject;
    createdBy: PersonRef;
    createdAt: string;
    updatedAt: string;
    canEdit: boolean;
};

export type SupplierOrderSummary = {
    id: number;
    number: string;
    supplierName: string;
    currency: Currency;
    orderDate: string;
    total: number;
    project: OrderProject;
    createdBy: PersonRef;
    createdAt: string;
    updatedAt: string;
    /** The most recently changed of its project's orders the caller sees. */
    lastEdited: boolean;
    canEdit: boolean;
};

export type SaveSupplierOrder = { supplierName: string; currency: Currency; orderDate: string; content: OrderContent; updatedAt: string };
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
        queryFn: async () => (await http.get<{ date: string; lbpPerUsd: number | null; effectiveFrom: string | null }>("/supplier-orders/rate", { params: { date } })).data,
        enabled: /^\d{4}-\d{2}-\d{2}$/.test(date),
        staleTime: 5 * 60_000,
    });
}

export function useCreateSupplierOrder() {
    const invalidate = useInvalidate();
    return useMutation({
        mutationFn: async ({ projectId, ...body }: { projectId: number; supplierName?: string; currency?: Currency; orderDate?: string }) =>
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
