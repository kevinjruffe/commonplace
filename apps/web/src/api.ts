import type {
  CreateQuoteInput,
  Quote,
  SearchResult,
  UpdateQuoteInput,
} from "@commonplace/contracts";

export const apiBase =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? "http://localhost:8787" : "");

export async function login(email: string, password: string): Promise<void> {
  await request("/auth/login", { method: "POST", body: { email, password } });
}

export async function getMe(): Promise<{ email: string }> {
  return request("/me");
}

export async function fetchRandomQuote(
  filters: URLSearchParams = new URLSearchParams(),
): Promise<Quote> {
  return request(`/quotes/random?${filters}`);
}

export async function fetchQuotes(
  filters: URLSearchParams = new URLSearchParams(),
): Promise<Quote[]> {
  filters.set("order", filters.get("order") ?? "oldest");
  filters.set("limit", filters.get("limit") ?? "100");
  return request(`/quotes?${filters}`);
}

export async function search(q: string): Promise<SearchResult> {
  return request(`/search?q=${encodeURIComponent(q)}`);
}

export async function createQuote(input: CreateQuoteInput): Promise<Quote> {
  return request("/quotes", { method: "POST", body: input });
}

export async function updateQuote(id: string, input: UpdateQuoteInput): Promise<Quote> {
  return request(`/quotes/${id}`, { method: "PATCH", body: input });
}

export async function removeQuote(id: string): Promise<void> {
  await request(`/quotes/${id}`, { method: "DELETE" });
}

async function request<T>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const response = await fetch(`${apiBase}${path}`, {
    method: options.method ?? "GET",
    credentials: "include",
    headers: options.body ? { "content-type": "application/json" } : undefined,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  if (!response.ok) {
    throw new Error(
      (await response.json().catch(() => null))?.error ?? `Request failed: ${response.status}`,
    );
  }

  return response.json() as Promise<T>;
}
