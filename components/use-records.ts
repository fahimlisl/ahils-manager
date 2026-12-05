"use client";

import useSWR, { useSWRConfig } from "swr";
import { api, filteredUrl, write } from "@/lib/client";
import {
  type Customer,
  type CustomerInput,
  type DashboardData,
  type Enquiry,
  type EnquiryInput,
  type Filters,
  type Location,
  type PageResult,
  type Status,
} from "@/lib/records";

export function useRecords(showDashboard: boolean) {
  const { mutate } = useSWRConfig();
  const dashboard = useSWR<DashboardData>(showDashboard ? "/api/dashboard" : null, api);
  const locations = useSWR<Location[]>("/api/locations", api);
  const invalidate = () => {
    void mutate(
      (key) => typeof key === "string" && key.startsWith("/api/") && !key.startsWith("/api/auth"),
    );
  };

  async function saveCustomer(data: CustomerInput, entry?: Customer) {
    const record = await write<Customer>(
      entry ? `/api/customers/${entry._id}` : "/api/customers",
      entry ? "PATCH" : "POST",
      data,
    );
    invalidate();
    return record;
  }

  async function saveEnquiry(data: EnquiryInput, entry?: Enquiry) {
    const record = await write<Enquiry>(
      entry ? `/api/enquiries/${entry._id}` : "/api/enquiries",
      entry ? "PATCH" : "POST",
      data,
    );
    invalidate();
    return record;
  }

  async function changeStatus(record: Enquiry, status: Status) {
    const updated = await write<Enquiry>(`/api/enquiries/${record._id}/status`, "PATCH", {
      status,
    });
    invalidate();
    return updated;
  }

  async function remove(kind: "customers" | "enquiries", id: string) {
    await write(`/api/${kind}/${id}`, "DELETE");
    invalidate();
  }

  return {
    dashboard: dashboard.data,
    dashboardError: dashboard.error,
    retryDashboard: dashboard.mutate,
    locations: locations.data ?? [],
    saveCustomer,
    saveEnquiry,
    changeStatus,
    remove,
    invalidate,
  };
}

export function useList<T extends Customer | Enquiry>(
  kind: "customers" | "enquiries",
  filters: Filters,
  size = 12,
  enabled = true,
) {
  const list = useSWR<PageResult<T>>(enabled ? filteredUrl(kind, filters, size) : null, api, {
    keepPreviousData: false,
  });
  return { data: list.data, error: list.error, retry: list.mutate };
}
