import { Hono } from "hono";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createApiToken,
  createBrowserSession,
  createSessionToken,
  findAuthUser,
  getSessionToken,
  hashPassword,
  hashToken,
  login,
  logout,
  requireAuth,
  revokeApiToken,
  setSessionCookie,
  verifyPassword,
} from "../src/services/auth.js";
import { createFakeDb } from "./fake-db.js";

const user = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "reader@example.com",
  passwordHash: "",
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("authentication services", () => {
  it("creates opaque session tokens and stable token hashes", () => {
    const token = createSessionToken();

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(hashToken("secret")).toBe(hashToken("secret"));
    expect(hashToken("secret")).not.toBe(hashToken("different"));
  });

  it("hashes and verifies passwords", async () => {
    const stored = await hashPassword("password123");

    await expect(verifyPassword("password123", stored)).resolves.toBe(true);
    await expect(verifyPassword("wrong-password", stored)).resolves.toBe(false);
    await expect(verifyPassword("password123", "invalid")).resolves.toBe(false);
  });

  it("creates a browser session", async () => {
    const fake = createFakeDb([{ operation: "insert", value: [] }]);
    const before = Date.now();

    const token = await createBrowserSession(fake.db as never, user.id);
    const after = Date.now();

    expect(token).toHaveLength(43);
    const values = fake.calls[0].methods.find(([method]) => method === "values")?.[1][0] as {
      userId: string;
      tokenHash: string;
      expiresAt: Date;
    };
    expect(values).toMatchObject({
      userId: user.id,
      tokenHash: hashToken(token),
    });
    expect(values.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 30 * 24 * 60 * 60 * 1000);
    expect(values.expiresAt.getTime()).toBeLessThanOrEqual(after + 30 * 24 * 60 * 60 * 1000);
    expect(fake.remaining()).toBe(0);
  });

  it("logs in an existing user case-insensitively", async () => {
    const passwordHash = await hashPassword("password123");
    const fake = createFakeDb([
      { operation: "select", value: [{ ...user, passwordHash }] },
      { operation: "select", value: [{ count: 1 }] },
      { operation: "insert", value: [] },
    ]);

    const result = await login(fake.db as never, {
      email: "READER@EXAMPLE.COM",
      password: "password123",
    });

    expect(result).toMatchObject({ ok: true, email: user.email });
    expect(result.ok && result.sessionToken).toHaveLength(43);
    expect(fake.db.insert).toHaveBeenCalledOnce();
    const sessionValues = fake.calls[2].methods.find(([method]) => method === "values")?.[1][0] as {
      userId: string;
    };
    expect(sessionValues.userId).toBe(user.id);
    expect(fake.remaining()).toBe(0);
  });

  it("bootstraps the first user with a normalized email and usable password hash", async () => {
    const created = { ...user, passwordHash: await hashPassword("password123") };
    const fake = createFakeDb([
      { operation: "select", value: [] },
      { operation: "select", value: [{ count: 0 }] },
      { operation: "insert", value: [created] },
      { operation: "insert", value: [] },
    ]);

    const result = await login(fake.db as never, {
      email: "READER@EXAMPLE.COM",
      password: "password123",
    });

    expect(result).toMatchObject({ ok: true, email: user.email });
    const insertedUser = fake.calls[2].methods.find(([method]) => method === "values")?.[1][0] as {
      email: string;
      passwordHash: string;
    };
    expect(insertedUser.email).toBe(user.email);
    await expect(verifyPassword("password123", insertedUser.passwordHash)).resolves.toBe(true);
    const insertedSession = fake.calls[3].methods.find(
      ([method]) => method === "values",
    )?.[1][0] as {
      userId: string;
    };
    expect(insertedSession.userId).toBe(user.id);
    expect(fake.remaining()).toBe(0);
  });

  it("rejects an unknown user after bootstrap is no longer allowed", async () => {
    const unknown = createFakeDb([
      { operation: "select", value: [] },
      { operation: "select", value: [{ count: 2 }] },
    ]);

    await expect(
      login(unknown.db as never, { email: "missing@example.com", password: "password123" }),
    ).resolves.toEqual({ ok: false });
    expect(unknown.db.insert).not.toHaveBeenCalled();
  });

  it("rejects a bad password without creating a session", async () => {
    const passwordHash = await hashPassword("password123");
    const wrongPassword = createFakeDb([
      { operation: "select", value: [{ ...user, passwordHash }] },
      { operation: "select", value: [{ count: 1 }] },
    ]);

    await expect(
      login(wrongPassword.db as never, { email: user.email, password: "wrong-password" }),
    ).resolves.toEqual({ ok: false });
    expect(wrongPassword.db.insert).not.toHaveBeenCalled();
  });

  it("stores only an API-token hash and returns the one-time plaintext token", async () => {
    const createdAt = new Date("2026-01-02T00:00:00.000Z");
    const fake = createFakeDb([
      {
        operation: "insert",
        value: [{ id: "token-id", name: "CLI", createdAt }],
      },
    ]);

    const token = await createApiToken(fake.db as never, user.id, { name: "CLI" });

    expect(token).toEqual({
      id: "token-id",
      name: "CLI",
      token: expect.stringMatching(/^cp_[A-Za-z0-9_-]{43}$/),
      createdAt: createdAt.toISOString(),
    });
    const stored = fake.calls[0].methods.find(([method]) => method === "values")?.[1][0] as {
      userId: string;
      name: string;
      tokenHash: string;
    };
    expect(stored).toEqual({
      userId: user.id,
      name: "CLI",
      tokenHash: hashToken(token.token),
    });
    expect(stored.tokenHash).not.toContain(token.token);
  });

  it("marks an API token revoked instead of deleting it", async () => {
    const fake = createFakeDb([{ operation: "update", value: [] }]);
    const before = Date.now();

    await revokeApiToken(fake.db as never, user.id, "token-id");

    const values = fake.calls[0].methods.find(([method]) => method === "set")?.[1][0] as {
      revokedAt: Date;
    };
    expect(values.revokedAt.getTime()).toBeGreaterThanOrEqual(before);
    expect(values.revokedAt.getTime()).toBeLessThanOrEqual(Date.now());
    expect(fake.calls[0].methods.map(([method]) => method)).toEqual(["set", "where"]);
  });

  it("logs out only when a session token exists", async () => {
    const empty = createFakeDb([]);
    await logout(empty.db as never, undefined);
    expect(empty.db.delete).not.toHaveBeenCalled();

    const fake = createFakeDb([{ operation: "delete", value: [] }]);
    await logout(fake.db as never, "session-token");
    expect(fake.calls[0].methods.map(([method]) => method)).toEqual(["where"]);
    expect(fake.remaining()).toBe(0);
  });

  it("finds bearer and cookie authenticated users through their respective joins", async () => {
    const bearerDb = createFakeDb([{ operation: "select", value: [{ user }] }]);
    const cookieDb = createFakeDb([{ operation: "select", value: [{ user }] }]);

    expect(
      await runContext({ authorization: "Bearer api-token" }, (context) =>
        findAuthUser(bearerDb.db as never, context),
      ),
    ).toEqual(user);
    expect(bearerDb.calls[0].methods.map(([method]) => method)).toEqual([
      "from",
      "innerJoin",
      "where",
    ]);
    expect(
      await runContext({ cookie: "commonplace_session=session-token" }, (context) =>
        findAuthUser(cookieDb.db as never, context),
      ),
    ).toEqual(user);
    expect(cookieDb.calls[0].methods.map(([method]) => method)).toEqual([
      "from",
      "innerJoin",
      "where",
    ]);
  });

  it("returns null when credentials are absent or unknown", async () => {
    const absent = createFakeDb([]);
    const unknown = createFakeDb([{ operation: "select", value: [] }]);

    expect(await runContext({}, (context) => findAuthUser(absent.db as never, context))).toBeNull();
    expect(
      await runContext({ authorization: "Bearer unknown" }, (context) =>
        findAuthUser(unknown.db as never, context),
      ),
    ).toBeNull();
  });

  it("reads the session cookie from the request", async () => {
    await expect(
      runContext({ cookie: "commonplace_session=session-token; theme=dark" }, async (context) =>
        getSessionToken(context),
      ),
    ).resolves.toBe("session-token");
  });

  it("writes a production session cookie with the required security attributes", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const response = await runResponse((context) => {
      setSessionCookie(context, "session-token");
      return context.text("ok");
    });

    const cookie = response.headers.get("set-cookie");
    expect(cookie).toContain("commonplace_session=session-token");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("Max-Age=2592000");
  });

  it("does not mark local-development session cookies as secure", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const response = await runResponse((context) => {
      setSessionCookie(context, "session-token");
      return context.text("ok");
    });

    expect(response.headers.get("set-cookie")).not.toContain("Secure");
  });

  it("protects routes and exposes the authenticated user", async () => {
    const authorizedDb = createFakeDb([{ operation: "select", value: [{ user }] }]);
    const authorized = new Hono();
    authorized.use("*", requireAuth(authorizedDb.db as never));
    authorized.get("/", (context) => context.json({ email: context.get("user").email }));

    const deniedDb = createFakeDb([]);
    const denied = new Hono();
    denied.use("*", requireAuth(deniedDb.db as never));
    denied.get("/", (context) => context.text("unreachable"));

    const [okResponse, deniedResponse] = await Promise.all([
      authorized.request("/", { headers: { cookie: "commonplace_session=valid" } }),
      denied.request("/"),
    ]);
    expect(await okResponse.json()).toEqual({ email: user.email });
    expect(deniedResponse.status).toBe(401);
    expect(await deniedResponse.json()).toEqual({ error: "Unauthorized" });
  });
});

async function runContext<T>(
  headers: Record<string, string>,
  callback: (context: Parameters<Parameters<Hono["get"]>[1]>[0]) => Promise<T>,
): Promise<T> {
  let result!: T;
  const app = new Hono();
  app.get("/", async (context) => {
    result = await callback(context);
    return context.text("ok");
  });
  await app.request("/", { headers });
  return result;
}

async function runResponse(
  callback: (context: Parameters<Parameters<Hono["get"]>[1]>[0]) => Response,
): Promise<Response> {
  const app = new Hono();
  app.get("/", callback);
  return app.request("/");
}
