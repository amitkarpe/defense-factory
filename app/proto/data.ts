import { useCustom, type DataProvider } from "@refinedev/core";
export type Row = {
  id: string;
  title: string;
  resource: string;
  resource_id: string;
  account: string;
  type: string;
  module: string;
  severity: string;
  status: string;
  due_at: string;
  first_seen: string;
  revision: number;
  region: string;
  owner: string;
  [key: string]: any;
};
export type Person = { name: string; role: "ops" | "manager" | "viewer" };
export const API =
  import.meta.env.VITE_DF_ESTATE_URL ?? "http://127.0.0.1:4481";
export const NOW = Date.parse("2026-11-13T00:00:00+08:00");
export const number = (n: number) => new Intl.NumberFormat("en-GB").format(n);
export const sgt = (s: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Singapore",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(s)) + " SGT";
export const due = (s: string) => {
  const days = (Date.parse(s) - NOW) / 86400000;
  if (days < 0) return days > -1 ? 'Less than 1 day late' : `${Math.floor(-days)} days late`;
  return days === 0 ? 'Due today' : `Due in ${Math.ceil(days)} days`;
};
export async function api(
  person: string,
  path: string,
  method = "GET",
  body?: unknown,
) {
  const response = await fetch(API + "/api" + path, {
    method,
    headers: { "x-df-person": person, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok)
    throw Object.assign(
      new Error(data.error ?? "The server could not answer"),
      { statusCode: response.status },
    );
  return data;
}
export function provider(person: string): DataProvider {
  return {
    getApiUrl: () => API + "/api",
    getList: async ({ resource, pagination, meta }) => {
      const query = new URLSearchParams(meta?.query ?? {});
      query.set(
        "offset",
        String(
          ((pagination?.currentPage ?? 1) - 1) * (pagination?.pageSize ?? 200),
        ),
      );
      query.set("limit", String(pagination?.pageSize ?? 200));
      return api(person, `/${resource}?${query}`);
    },
    getOne: async ({ resource, id }) => ({
      data: await api(person, `/${resource}/${id}`),
    }),
    create: async ({ resource, variables }) => ({
      data: await api(person, `/${resource}`, "POST", variables),
    }),
    update: async () => {
      throw new Error("Use a change request.");
    },
    deleteOne: async ({ resource, id }) => ({
      data: await api(person, `/${resource}/${id}`, "DELETE"),
    }),
    custom: async ({ url, method, payload }) => ({
      data: await api(person, url, method.toUpperCase(), payload),
    }),
  };
}
export function useApi(path: string) {
  return useCustom<any>({
    url: path,
    method: "get",
    queryOptions: { retry: false, refetchOnWindowFocus: false },
    errorNotification: false,
  }).query;
}
