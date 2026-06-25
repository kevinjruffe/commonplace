import { swaggerUI } from "@hono/swagger-ui";
import { OpenAPIHono } from "@hono/zod-openapi";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { cors } from "hono/cors";
import { serveStatic } from "@hono/node-server/serve-static";
import {
  createApiToken,
  hashPassword,
  getSessionToken,
  login,
  logout,
  requireAuth,
  revokeApiToken,
  setSessionCookie,
  type AuthVariables,
} from "./services/auth.js";
import {
  createQuote,
  deleteQuote,
  getQuote,
  listQuotes,
  randomQuote,
  searchLibrary,
  updateQuote,
} from "./services/quotes.js";
import type { Db } from "./db/client.js";
import {
  createQuoteRoute,
  createTokenRoute,
  deleteQuoteRoute,
  deleteTokenRoute,
  getQuoteRoute,
  healthRoute,
  listQuotesRoute,
  loginRoute,
  logoutRoute,
  meRoute,
  openApiDocument,
  randomQuoteRoute,
  searchRoute,
  updateQuoteRoute,
} from "./routes.js";
import { apiTokens, quotes, sessions, tags, users } from "./db/schema.js";

const e2eEmail = "reader@example.com";
const e2ePassword = "password123";

export function createApp(db: Db) {
  const app = new OpenAPIHono<{ Variables: AuthVariables }>();
  const webDist = fileURLToPath(new URL("../../web/dist", import.meta.url));

  app.use(
    "*",
    cors({
      origin: process.env.WEB_ORIGIN ?? "http://localhost:5173",
      credentials: true,
    }),
  );

  ["/tokens/*", "/quotes/*", "/quotes", "/auth/logout", "/me", "/search"].map((path) =>
    app.use(path, requireAuth(db)),
  );

  app.openapi(healthRoute, (c) => c.json({ ok: true }));

  if (process.env.E2E_TEST_MODE === "true") {
    app.post("/test/e2e/reset", async (c) => {
      const passwordHash = await hashPassword(e2ePassword);
      const [user] = await db
        .insert(users)
        .values({ email: e2eEmail, passwordHash })
        .onConflictDoUpdate({
          target: users.email,
          set: { passwordHash },
        })
        .returning();

      await Promise.all([
        db.delete(sessions).where(eq(sessions.userId, user.id)),
        db.delete(apiTokens).where(eq(apiTokens.userId, user.id)),
      ]);
      await db.delete(quotes).where(eq(quotes.userId, user.id));
      await db.delete(tags).where(eq(tags.userId, user.id));

      return c.json({ ok: true });
    });
  }

  app.doc("/openapi.json", openApiDocument);
  if (process.env.NODE_ENV !== "production") {
    app.get("/docs", swaggerUI({ url: "/openapi.json" }));
  }

  app.openapi(loginRoute, async (c) => {
    const result = await login(db, c.req.valid("json"));
    if (!result.ok) {
      return c.json({ error: "Invalid email or password" }, 401);
    }

    setSessionCookie(c, result.sessionToken);
    return c.json({ email: result.email });
  });

  app.openapi(logoutRoute, async (c) => {
    await logout(db, getSessionToken(c));
    return c.json({ ok: true });
  });

  app.openapi(meRoute, (c) => c.json({ email: c.get("user").email }));

  app.openapi(createTokenRoute, async (c) => {
    const token = await createApiToken(db, c.get("user").id, c.req.valid("json"));
    return c.json(token, 201);
  });

  app.openapi(listQuotesRoute, async (c) =>
    c.json(await listQuotes(db, c.get("user").id, c.req.valid("query"))),
  );

  app.openapi(createQuoteRoute, async (c) =>
    c.json(await createQuote(db, c.get("user").id, c.req.valid("json")), 201),
  );

  app.openapi(randomQuoteRoute, async (c) => {
    const quote = await randomQuote(db, c.get("user").id, c.req.valid("query"));
    return quote ? c.json(quote) : c.json({ error: "No quotes found" }, 404);
  });

  app.openapi(searchRoute, async (c) => {
    const q = c.req.valid("query").q ?? "";
    return c.json(
      q
        ? await searchLibrary(db, c.get("user").id, q)
        : { quotes: [], authors: [], sources: [], tags: [] },
    );
  });

  app.openapi(getQuoteRoute, async (c) => {
    const quote = await getQuote(db, c.get("user").id, c.req.valid("param").id);
    return quote ? c.json(quote) : c.json({ error: "Not found" }, 404);
  });

  app.openapi(updateQuoteRoute, async (c) => {
    const quote = await updateQuote(
      db,
      c.get("user").id,
      c.req.valid("param").id,
      c.req.valid("json"),
    );
    return quote ? c.json(quote) : c.json({ error: "Not found" }, 404);
  });

  app.openapi(deleteQuoteRoute, async (c) => {
    const deleted = await deleteQuote(db, c.get("user").id, c.req.valid("param").id);
    return deleted ? c.json({ ok: true }) : c.json({ error: "Not found" }, 404);
  });

  app.openapi(deleteTokenRoute, async (c) => {
    await revokeApiToken(db, c.get("user").id, c.req.valid("param").id);
    return c.json({ ok: true });
  });

  app.use("/assets/*", serveStatic({ root: webDist }));
  app.use("/favicon-book-open.svg", serveStatic({ root: webDist }));
  app.use("*", serveStatic({ path: `${webDist}/index.html` }));

  return app;
}
