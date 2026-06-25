import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createApiToken: vi.fn<(...args: unknown[]) => unknown>(),
  createQuote: vi.fn<(...args: unknown[]) => unknown>(),
  deleteQuote: vi.fn<(...args: unknown[]) => unknown>(),
  getQuote: vi.fn<(...args: unknown[]) => unknown>(),
  getSessionToken: vi.fn<(...args: unknown[]) => unknown>(),
  login: vi.fn<(...args: unknown[]) => unknown>(),
  logout: vi.fn<(...args: unknown[]) => unknown>(),
  listQuotes: vi.fn<(...args: unknown[]) => unknown>(),
  randomQuote: vi.fn<(...args: unknown[]) => unknown>(),
  revokeApiToken: vi.fn<(...args: unknown[]) => unknown>(),
  searchLibrary: vi.fn<(...args: unknown[]) => unknown>(),
  setSessionCookie: vi.fn<(...args: unknown[]) => unknown>(),
  updateQuote: vi.fn<(...args: unknown[]) => unknown>(),
}));

vi.mock("../src/services/auth.js", () => ({
  createApiToken: mocks.createApiToken,
  getSessionToken: mocks.getSessionToken,
  hashPassword: vi.fn<(...args: unknown[]) => unknown>(),
  login: mocks.login,
  logout: mocks.logout,
  requireAuth: () => async (context: any, next: () => Promise<void>) => {
    context.set("user", { id: userId, email: "reader@example.com" });
    await next();
  },
  revokeApiToken: mocks.revokeApiToken,
  setSessionCookie: mocks.setSessionCookie,
}));

vi.mock("../src/services/quotes.js", () => ({
  createQuote: mocks.createQuote,
  deleteQuote: mocks.deleteQuote,
  getQuote: mocks.getQuote,
  listQuotes: mocks.listQuotes,
  randomQuote: mocks.randomQuote,
  searchLibrary: mocks.searchLibrary,
  updateQuote: mocks.updateQuote,
}));

import { createApp } from "../src/app.js";

const userId = "11111111-1111-4111-8111-111111111111";
const quoteId = "22222222-2222-4222-8222-222222222222";
const tokenId = "33333333-3333-4333-8333-333333333333";
const quote = {
  id: quoteId,
  text: "Keep it.",
  author: "Ada",
  source: "Notebook",
  tags: [],
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

describe("API application", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSessionToken.mockReturnValue("session-token");
    mocks.login.mockResolvedValue({
      ok: true,
      email: "reader@example.com",
      sessionToken: "session-token",
    });
    mocks.listQuotes.mockResolvedValue([quote]);
    mocks.createQuote.mockResolvedValue(quote);
    mocks.randomQuote.mockResolvedValue(quote);
    mocks.searchLibrary.mockResolvedValue({
      quotes: [quote],
      authors: ["Ada"],
      sources: ["Notebook"],
      tags: [],
    });
    mocks.getQuote.mockResolvedValue(quote);
    mocks.updateQuote.mockResolvedValue(quote);
    mocks.deleteQuote.mockResolvedValue(true);
    mocks.createApiToken.mockResolvedValue({
      id: tokenId,
      name: "CLI",
      token: "cp_token",
      createdAt: "2026-01-01T00:00:00.000Z",
    });
  });

  it("publishes health and OpenAPI metadata", async () => {
    const app = createApp({} as never);
    const [health, document] = await Promise.all([
      app.request("/health"),
      app.request("/openapi.json"),
    ]);

    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ ok: true });
    expect(document.status).toBe(200);
    expect(await document.json()).toMatchObject({
      openapi: "3.0.0",
      info: { title: "Commonplace API", version: "0.1.0" },
      paths: {
        "/auth/login": { post: expect.any(Object) },
        "/quotes": { get: expect.any(Object), post: expect.any(Object) },
        "/quotes/{id}": {
          get: expect.any(Object),
          patch: expect.any(Object),
          delete: expect.any(Object),
        },
      },
    });
  });

  it("returns the authenticated user's email", async () => {
    const response = await createApp({} as never).request("/me");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ email: "reader@example.com" });
  });

  it("sets a session cookie after successful login", async () => {
    const app = createApp({} as never);
    const credentials = { email: "reader@example.com", password: "password123" };

    const response = await requestJson(app, "/auth/login", "POST", credentials);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ email: "reader@example.com" });
    expect(mocks.login).toHaveBeenCalledWith(expect.anything(), credentials);
    expect(mocks.setSessionCookie).toHaveBeenCalledWith(expect.anything(), "session-token");
  });

  it("does not set a cookie when login credentials are rejected", async () => {
    mocks.login.mockResolvedValue({ ok: false });
    const response = await requestJson(createApp({} as never), "/auth/login", "POST", {
      email: "reader@example.com",
      password: "wrong-password",
    });

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Invalid email or password" });
    expect(mocks.setSessionCookie).not.toHaveBeenCalled();
  });

  it("logs out the session identified by the request cookie", async () => {
    const response = await createApp({} as never).request("/auth/logout", { method: "POST" });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(mocks.getSessionToken).toHaveBeenCalledOnce();
    expect(mocks.logout).toHaveBeenCalledWith(expect.anything(), "session-token");
  });

  it("creates an API token for the authenticated user with validated input", async () => {
    const response = await requestJson(createApp({} as never), "/tokens", "POST", {
      name: "  CLI  ",
    });

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({
      id: tokenId,
      name: "CLI",
      token: "cp_token",
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    expect(mocks.createApiToken).toHaveBeenCalledWith(expect.anything(), userId, { name: "CLI" });
  });

  it("coerces quote-list query parameters and applies defaults", async () => {
    const app = createApp({} as never);

    const [filteredResponse, defaultResponse] = await Promise.all([
      app.request("/quotes?author=Ada&source=Notebook&tag=Reading&order=newest&limit=10&offset=2"),
      app.request("/quotes"),
    ]);

    expect(filteredResponse.status).toBe(200);
    expect(defaultResponse.status).toBe(200);
    expect(await filteredResponse.json()).toEqual([quote]);
    expect(mocks.listQuotes).toHaveBeenNthCalledWith(1, expect.anything(), userId, {
      author: "Ada",
      source: "Notebook",
      tag: "Reading",
      order: "newest",
      limit: 10,
      offset: 2,
    });
    expect(mocks.listQuotes).toHaveBeenNthCalledWith(2, expect.anything(), userId, {
      order: "oldest",
      limit: 50,
      offset: 0,
    });
  });

  it("passes normalized quote input to the creation service", async () => {
    const response = await requestJson(createApp({} as never), "/quotes", "POST", {
      text: "  Keep it.  ",
      author: "  Ada  ",
      source: "  Notebook  ",
      tags: ["  Reading  "],
    });

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual(quote);
    expect(mocks.createQuote).toHaveBeenCalledWith(expect.anything(), userId, {
      text: "Keep it.",
      author: "Ada",
      source: "Notebook",
      tags: ["Reading"],
    });
  });

  it("returns a random quote using the requested filters", async () => {
    const response = await createApp({} as never).request(
      "/quotes/random?author=Ada&source=Notebook&tag=Reading",
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(quote);
    expect(mocks.randomQuote).toHaveBeenCalledWith(expect.anything(), userId, {
      author: "Ada",
      source: "Notebook",
      tag: "Reading",
    });
  });

  it("returns 404 when no quote matches the random filters", async () => {
    mocks.randomQuote.mockResolvedValue(null);
    const response = await createApp({} as never).request("/quotes/random");

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "No quotes found" });
  });

  it("searches with a trimmed term and avoids a service call for an empty search", async () => {
    const app = createApp({} as never);

    const [searchResponse, emptySearchResponse] = await Promise.all([
      app.request("/search?q=%20Ada%20"),
      app.request("/search?q=%20%20"),
    ]);

    expect(searchResponse.status).toBe(200);
    expect(await searchResponse.json()).toMatchObject({ authors: ["Ada"] });
    expect(await emptySearchResponse.json()).toEqual({
      quotes: [],
      authors: [],
      sources: [],
      tags: [],
    });
    expect(mocks.searchLibrary).toHaveBeenCalledOnce();
    expect(mocks.searchLibrary).toHaveBeenCalledWith(expect.anything(), userId, "Ada");
  });

  it("gets a quote scoped to the authenticated user", async () => {
    const response = await createApp({} as never).request(`/quotes/${quoteId}`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(quote);
    expect(mocks.getQuote).toHaveBeenCalledWith(expect.anything(), userId, quoteId);
  });

  it("passes normalized quote updates to the service", async () => {
    const response = await requestJson(createApp({} as never), `/quotes/${quoteId}`, "PATCH", {
      text: "  Changed  ",
      tags: ["  Reading  "],
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(quote);
    expect(mocks.updateQuote).toHaveBeenCalledWith(expect.anything(), userId, quoteId, {
      text: "Changed",
      tags: ["Reading"],
    });
  });

  it("deletes quotes and revokes tokens within the authenticated user's scope", async () => {
    const app = createApp({} as never);
    const [quoteResponse, tokenResponse] = await Promise.all([
      app.request(`/quotes/${quoteId}`, { method: "DELETE" }),
      app.request(`/tokens/${tokenId}`, { method: "DELETE" }),
    ]);

    expect(quoteResponse.status).toBe(200);
    expect(await quoteResponse.json()).toEqual({ ok: true });
    expect(tokenResponse.status).toBe(200);
    expect(await tokenResponse.json()).toEqual({ ok: true });
    expect(mocks.deleteQuote).toHaveBeenCalledWith(expect.anything(), userId, quoteId);
    expect(mocks.revokeApiToken).toHaveBeenCalledWith(expect.anything(), userId, tokenId);
  });

  it.each([
    ["get", () => createApp({} as never).request(`/quotes/${quoteId}`), mocks.getQuote],
    [
      "update",
      () => requestJson(createApp({} as never), `/quotes/${quoteId}`, "PATCH", { text: "Changed" }),
      mocks.updateQuote,
    ],
    [
      "delete",
      () => createApp({} as never).request(`/quotes/${quoteId}`, { method: "DELETE" }),
      mocks.deleteQuote,
    ],
  ])("maps a missing quote from %s to 404", async (_operation, makeRequest, service) => {
    service.mockResolvedValueOnce(service === mocks.deleteQuote ? false : null);

    const response = await makeRequest();

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Not found" });
  });

  it.each([
    ["an invalid quote id", `/quotes/not-a-uuid`, "GET", undefined, mocks.getQuote],
    ["an invalid list limit", "/quotes?limit=0", "GET", undefined, mocks.listQuotes],
    ["an empty token name", "/tokens", "POST", { name: " " }, mocks.createApiToken],
  ])("returns 400 without calling services for %s", async (_case, path, method, body, service) => {
    const app = createApp({} as never);
    const response = body
      ? await requestJson(app, path, method, body)
      : await app.request(path, { method });

    expect(response.status).toBe(400);
    expect(service).not.toHaveBeenCalled();
  });
});

function requestJson(
  app: ReturnType<typeof createApp>,
  path: string,
  method: string,
  body: unknown,
): Promise<Response> {
  return app.request(path, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}
