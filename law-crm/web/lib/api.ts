export class ApiError extends Error {
  constructor(public status: number, message: string, public data: any) {
    super(message);
  }
}

/** Calls the API (same origin, via the /api rewrite). Throws ApiError with the server's message. */
export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: opts.method ?? (opts.body || opts.form ? "POST" : "GET"),
    headers: opts.body ? { "content-type": "application/json" } : undefined,
    body: opts.form ?? (opts.body ? JSON.stringify(opts.body) : undefined),
    credentials: "same-origin",
  });
  const data = res.headers.get("content-type")?.includes("json") ? await res.json() : null;
  if (!res.ok) {
    if (res.status === 401 && typeof window !== "undefined" && !path.startsWith("/auth") && !path.startsWith("/sign") && !path.startsWith("/verify")) {
      window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
    }
    throw new ApiError(res.status, data?.error ?? `Request failed (${res.status})`, data);
  }
  return data as T;
}

export const money = (cents: number | null | undefined, currency = "USD") =>
  cents == null ? "—" : new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);

/** "1,234.50" → 123450 cents; null if not a number. */
export function toCents(input: string): number | null {
  const n = Number(input.replace(/[^0-9.-]/g, ""));
  return input.trim() === "" || Number.isNaN(n) ? null : Math.round(n * 100);
}

export const date = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleDateString("en-US", { dateStyle: "medium" }) : "—";

export const dateTime = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }) : "—";

export const isoDay = (d: Date) => d.toISOString().slice(0, 10);
