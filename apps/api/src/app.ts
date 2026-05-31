import { createTokenSchema, listQuotesQuerySchema, loginSchema, quoteFilterSchema, updateQuoteSchema, createQuoteSchema } from "@commonplace/contracts";
import { swaggerUI } from "@hono/swagger-ui";
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { fileURLToPath } from "node:url";
import { and, eq, sql } from "drizzle-orm";
import { cors } from "hono/cors";
import { serveStatic } from "@hono/node-server/serve-static";
import { createBrowserSession, createSessionToken, hashPassword, hashToken, requireAuth, setSessionCookie, verifyPassword, type AuthVariables } from "./auth.js";
import type { Db } from "./db/client.js";
import { apiTokens, sessions, users } from "./db/schema.js";
import { createQuote, deleteQuote, getQuote, listQuotes, randomQuote, searchLibrary, updateQuote } from "./quotes.js";

const searchQuerySchema = z.object({ q: z.string().trim().optional() });
const uuidParamSchema = z.object({ id: z.string().uuid() });

export function createApp(db: Db) {
  const app = new OpenAPIHono<{ Variables: AuthVariables }>();
  const webDist = fileURLToPath(new URL("../../web/dist", import.meta.url));

  app.use(
    "*",
    cors({
      origin: process.env.WEB_ORIGIN ?? "http://localhost:5173",
      credentials: true
    })
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/health",
      tags: ["System"],
      responses: { 200: { description: "Health check" } }
    }),
    (c) => c.json({ ok: true })
  );

  app.doc("/openapi.json", {
    openapi: "3.0.0",
    info: { title: "Commonplace API", version: "0.1.0" },
    tags: [
      { name: "System", description: "Operational endpoints" },
      { name: "Auth", description: "Browser session authentication" },
      { name: "Tokens", description: "API token management" },
      { name: "Quotes", description: "Quote library operations" },
      { name: "Search", description: "Library search" }
    ]
  });
  if (process.env.NODE_ENV !== "production") {
    app.get("/docs", swaggerUI({ url: "/openapi.json" }));
  }
  app.use("/tokens/*", requireAuth(db));
  app.use("/quotes/*", requireAuth(db));
  app.use("/quotes", requireAuth(db));
  app.use("/auth/logout", requireAuth(db));
  app.use("/me", requireAuth(db));
  app.use("/search", requireAuth(db));

  app.openapi(
    createRoute({
      method: "post",
      path: "/auth/login",
      tags: ["Auth"],
      request: { body: { content: { "application/json": { schema: loginSchema } } } },
      responses: {
        200: { description: "Logged in" },
        401: { description: "Invalid credentials" }
      }
    }),
    async (c) => {
      const input = c.req.valid("json");
      const [existing] = await db.select().from(users).where(eq(users.email, input.email.toLowerCase())).limit(1);
      const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(users);

      let user = existing;
      if (!user && count === 0) {
        [user] = await db
          .insert(users)
          .values({ email: input.email.toLowerCase(), passwordHash: await hashPassword(input.password) })
          .returning();
      }

      if (!user || !(await verifyPassword(input.password, user.passwordHash))) {
        return c.json({ error: "Invalid email or password" }, 401);
      }

      setSessionCookie(c, await createBrowserSession(db, user.id));
      return c.json({ email: user.email });
    }
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/auth/logout",
      tags: ["Auth"],
      responses: { 200: { description: "Logged out" }, 401: { description: "Unauthorized" } }
    }),
    async (c) => {
      const token = c.req.header("cookie")?.match(/commonplace_session=([^;]+)/)?.[1];
      if (token) {
        await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(decodeURIComponent(token))));
      }
      return c.json({ ok: true });
    }
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/me",
      tags: ["Auth"],
      responses: { 200: { description: "Current user" }, 401: { description: "Unauthorized" } }
    }),
    (c) => c.json({ email: c.get("user").email })
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/tokens",
      tags: ["Tokens"],
      request: { body: { content: { "application/json": { schema: createTokenSchema } } } },
      responses: { 201: { description: "API token created" }, 401: { description: "Unauthorized" } }
    }),
    async (c) => {
      const input = c.req.valid("json");
      const token = `cp_${createSessionToken()}`;
      const [row] = await db
        .insert(apiTokens)
        .values({ userId: c.get("user").id, name: input.name, tokenHash: hashToken(token) })
        .returning();
      return c.json({ id: row.id, name: row.name, token, createdAt: row.createdAt.toISOString() }, 201);
    }
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/quotes",
      tags: ["Quotes"],
      request: { query: listQuotesQuerySchema },
      responses: { 200: { description: "Quotes" }, 401: { description: "Unauthorized" } }
    }),
    async (c) => c.json(await listQuotes(db, c.get("user").id, c.req.valid("query")))
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/quotes",
      tags: ["Quotes"],
      request: { body: { content: { "application/json": { schema: createQuoteSchema } } } },
      responses: { 201: { description: "Quote created" }, 401: { description: "Unauthorized" } }
    }),
    async (c) => c.json(await createQuote(db, c.get("user").id, c.req.valid("json")), 201)
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/quotes/random",
      tags: ["Quotes"],
      request: { query: quoteFilterSchema },
      responses: { 200: { description: "Random quote" }, 404: { description: "No quote" } }
    }),
    async (c) => {
      const quote = await randomQuote(db, c.get("user").id, c.req.valid("query"));
      return quote ? c.json(quote) : c.json({ error: "No quotes found" }, 404);
    }
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/search",
      tags: ["Search"],
      request: { query: searchQuerySchema },
      responses: { 200: { description: "Search results" }, 401: { description: "Unauthorized" } }
    }),
    async (c) => {
      const q = c.req.valid("query").q ?? "";
      return c.json(q ? await searchLibrary(db, c.get("user").id, q) : { quotes: [], authors: [], sources: [], tags: [] });
    }
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/quotes/{id}",
      tags: ["Quotes"],
      request: { params: uuidParamSchema },
      responses: { 200: { description: "Quote" }, 401: { description: "Unauthorized" }, 404: { description: "Not found" } }
    }),
    async (c) => {
      const quote = await getQuote(db, c.get("user").id, c.req.valid("param").id);
      return quote ? c.json(quote) : c.json({ error: "Not found" }, 404);
    }
  );

  app.openapi(
    createRoute({
      method: "patch",
      path: "/quotes/{id}",
      tags: ["Quotes"],
      request: {
        params: uuidParamSchema,
        body: { content: { "application/json": { schema: updateQuoteSchema } } }
      },
      responses: { 200: { description: "Quote updated" }, 401: { description: "Unauthorized" }, 404: { description: "Not found" } }
    }),
    async (c) => {
      const quote = await updateQuote(db, c.get("user").id, c.req.valid("param").id, c.req.valid("json"));
      return quote ? c.json(quote) : c.json({ error: "Not found" }, 404);
    }
  );

  app.openapi(
    createRoute({
      method: "delete",
      path: "/quotes/{id}",
      tags: ["Quotes"],
      request: { params: uuidParamSchema },
      responses: { 200: { description: "Quote deleted" }, 401: { description: "Unauthorized" }, 404: { description: "Not found" } }
    }),
    async (c) => {
      const deleted = await deleteQuote(db, c.get("user").id, c.req.valid("param").id);
      return deleted ? c.json({ ok: true }) : c.json({ error: "Not found" }, 404);
    }
  );

  app.openapi(
    createRoute({
      method: "delete",
      path: "/tokens/{id}",
      tags: ["Tokens"],
      request: { params: uuidParamSchema },
      responses: { 200: { description: "API token revoked" }, 401: { description: "Unauthorized" } }
    }),
    async (c) => {
      await db.update(apiTokens).set({ revokedAt: new Date() }).where(and(eq(apiTokens.id, c.req.valid("param").id), eq(apiTokens.userId, c.get("user").id)));
      return c.json({ ok: true });
    }
  );

  app.use("/assets/*", serveStatic({ root: webDist }));
  app.use("*", serveStatic({ path: `${webDist}/index.html` }));

  return app;
}
