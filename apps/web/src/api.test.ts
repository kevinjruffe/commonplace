import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createQuote,
  fetchQuotes,
  fetchRandomQuote,
  getMe,
  login,
  removeQuote,
  search,
  updateQuote,
} from "./api";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("API client", () => {
  it("sends login credentials with the session-enabled JSON request", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(json({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);

    await login("reader@example.com", "password123");

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/auth\/login$/), {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "reader@example.com", password: "password123" }),
    });
  });

  it("reads the current user with session credentials", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(json({ email: "reader@example.com" }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getMe()).resolves.toEqual({ email: "reader@example.com" });

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/me$/), {
      method: "GET",
      credentials: "include",
      headers: undefined,
      body: undefined,
    });
  });

  it("encodes quote filters and search text without losing special characters", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => json([]));
    vi.stubGlobal("fetch", fetchMock);

    await fetchRandomQuote(new URLSearchParams({ tag: "reading notes", author: "Ada & Bob" }));
    await search("Ada & Bob");

    const randomUrl = calledUrl(fetchMock, 0);
    expect(randomUrl.pathname).toBe("/quotes/random");
    expect(Object.fromEntries(randomUrl.searchParams)).toEqual({
      tag: "reading notes",
      author: "Ada & Bob",
    });
    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      method: "GET",
      credentials: "include",
    });

    const searchUrl = calledUrl(fetchMock, 1);
    expect(searchUrl.pathname).toBe("/search");
    expect(searchUrl.searchParams.get("q")).toBe("Ada & Bob");
  });

  it("applies stable defaults when listing quotes", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => json([]));
    vi.stubGlobal("fetch", fetchMock);

    await fetchQuotes(new URLSearchParams({ author: "Ada" }));

    const url = calledUrl(fetchMock);
    expect(url.pathname).toBe("/quotes");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      author: "Ada",
      order: "oldest",
      limit: "100",
    });
    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      method: "GET",
      credentials: "include",
    });
  });

  it("preserves caller-supplied quote ordering and pagination", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => json([]));
    vi.stubGlobal("fetch", fetchMock);

    await fetchQuotes(new URLSearchParams({ order: "newest", limit: "10" }));

    const url = calledUrl(fetchMock);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      order: "newest",
      limit: "10",
    });
  });

  it("creates a quote with the complete JSON payload and returns the server representation", async () => {
    const quote = {
      id: "77777777-7777-4777-8777-777777777777",
      text: "Keep it.",
      author: null,
      source: null,
      tags: [],
      createdAt: new Date(0).toISOString(),
      updatedAt: new Date(0).toISOString(),
    };
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(json(quote, 201));
    vi.stubGlobal("fetch", fetchMock);

    const input = { text: "Keep it.", author: "Ada", source: "Notebook", tags: ["reading"] };
    await expect(createQuote(input)).resolves.toEqual(quote);

    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/quotes$/), {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    });
  });

  it("updates the identified quote with only the supplied fields", async () => {
    const id = "77777777-7777-4777-8777-777777777777";
    const updatedQuote = {
      id,
      text: "Changed",
      author: null,
      source: null,
      tags: [],
      createdAt: new Date(0).toISOString(),
      updatedAt: new Date(1).toISOString(),
    };
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(json(updatedQuote));
    vi.stubGlobal("fetch", fetchMock);

    await expect(updateQuote(id, { text: "Changed" })).resolves.toEqual(updatedQuote);

    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`/quotes/${id}$`)), {
      method: "PATCH",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: "Changed" }),
    });
  });

  it("deletes the identified quote without sending a request body", async () => {
    const id = "77777777-7777-4777-8777-777777777777";
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(json({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);

    await removeQuote(id);

    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`/quotes/${id}$`)), {
      method: "DELETE",
      credentials: "include",
      headers: undefined,
      body: undefined,
    });
  });

  it("uses API error messages", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ error: "Unauthorized" }, 401)),
    );

    await expect(getMe()).rejects.toThrow("Unauthorized");
  });

  it("falls back to status errors for invalid error responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("not json", { status: 503 })),
    );

    await expect(getMe()).rejects.toThrow("Request failed: 503");
  });
});

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function calledUrl(fetchMock: ReturnType<typeof vi.fn<typeof fetch>>, callIndex = 0): URL {
  return new URL(String(fetchMock.mock.calls[callIndex][0]), "http://web.test");
}
