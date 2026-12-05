import type { Filters } from "./records";

let refreshing: Promise<boolean> | null = null;
const sessionCheck = "/api/auth/session";
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
const request = (url: string, init?: RequestInit) =>
  fetch(url, { ...init, credentials: "same-origin", cache: "no-store" });
async function refreshSession() {
  const run = async () => {
    if ((await request(sessionCheck)).ok) return true;
    const next = await request("/api/auth/refresh", { method: "POST" });
    if (next.ok) return true;
    if (next.status === 409) {
      for (const delay of [150, 400, 900]) {
        await new Promise((resolve) => setTimeout(resolve, delay));
        if ((await request(sessionCheck)).ok) return true;
      }
      throw new ApiError(409, "Session is refreshing. Please try again.");
    }
    if (next.status !== 401)
      throw new ApiError(next.status, "Could not refresh your session. Please try again.");
    return false;
  };
  if (!refreshing)
    refreshing = (
      navigator.locks ? navigator.locks.request("fieldwork-refresh", run) : run()
    ).finally(() => {
      refreshing = null;
    });
  return refreshing;
}
export async function apiResponse(url: string, init?: RequestInit) {
  let response = await request(url, init);
  if (response.status === 401 && !url.startsWith("/api/auth/")) {
    if (await refreshSession()) response = await request(url, init);
    else if (window.location.pathname === "/workspace") window.location.assign("/login?expired=1");
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(
      response.status,
      body?.error?.message ?? "Something went wrong. Please try again.",
    );
  }
  return response;
}
export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  return (await (await apiResponse(url, init)).json()).data as T;
}
export const write = <T>(url: string, method: "POST" | "PATCH" | "DELETE", body?: unknown) =>
  api<T>(url, {
    method,
    ...(body !== undefined
      ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
      : {}),
  });
export function filteredUrl(entity: "customers" | "enquiries", filters: Filters, limit = 12) {
  const params = new URLSearchParams({ limit: String(limit) });
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, String(value));
  return `/api/${entity}?${params}`;
}
export const photoUrl = (id: string, photo: string) =>
  `/api/enquiries/${id}/photo?id=${encodeURIComponent(photo)}`;
export const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong. Please try again.";
