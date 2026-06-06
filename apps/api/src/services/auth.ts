import { timingSafeEqual, randomBytes, scrypt as scryptCallback, createHash } from "node:crypto";
import { promisify } from "node:util";
import type { ApiToken } from "@commonplace/contracts";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { getCookie, setCookie } from "hono/cookie";
import type { Context, MiddlewareHandler } from "hono";
import type { Db } from "../db/client.js";
import { apiTokens, sessions, users } from "../db/schema.js";

const scrypt = promisify(scryptCallback);
const sessionCookie = "commonplace_session";

export type AuthUser = typeof users.$inferSelect;

export type AuthVariables = {
  user: AuthUser;
};

export type LoginInput = {
  email: string;
  password: string;
};

export type CreateApiTokenInput = {
  name: string;
};

export type LoginResult =
  | {
      ok: true;
      email: string;
      sessionToken: string;
    }
  | {
      ok: false;
    };

export function createSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("base64url");
  const derived = (await scrypt(password, salt, 64)) as Buffer;
  return `${salt}:${derived.toString("base64url")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt, encoded] = stored.split(":");
  if (!salt || !encoded) {
    return false;
  }

  const expected = Buffer.from(encoded, "base64url");
  const actual = (await scrypt(password, salt, expected.length)) as Buffer;
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export async function createBrowserSession(db: Db, userId: string): Promise<string> {
  const token = createSessionToken();
  await db.insert(sessions).values({
    userId,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 30),
  });
  return token;
}

export async function login(db: Db, input: LoginInput): Promise<LoginResult> {
  const email = input.email.toLowerCase();
  const [[existing], [{ count }]] = await Promise.all([
    db.select().from(users).where(eq(users.email, email)).limit(1),
    db.select({ count: sql<number>`count(*)::int` }).from(users),
  ]);

  let user = existing;
  if (!user && count === 0) {
    [user] = await db
      .insert(users)
      .values({
        email,
        passwordHash: await hashPassword(input.password),
      })
      .returning();
  }

  if (!user || !(await verifyPassword(input.password, user.passwordHash))) {
    return { ok: false };
  }

  return {
    ok: true,
    email: user.email,
    sessionToken: await createBrowserSession(db, user.id),
  };
}

export async function createApiToken(
  db: Db,
  userId: string,
  input: CreateApiTokenInput,
): Promise<ApiToken> {
  const token = `cp_${createSessionToken()}`;
  const [row] = await db
    .insert(apiTokens)
    .values({ userId, name: input.name, tokenHash: hashToken(token) })
    .returning();

  return {
    id: row.id,
    name: row.name,
    token,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function revokeApiToken(db: Db, userId: string, tokenId: string): Promise<void> {
  await db
    .update(apiTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiTokens.id, tokenId), eq(apiTokens.userId, userId)));
}

export async function logout(db: Db, sessionToken: string | undefined): Promise<void> {
  if (!sessionToken) {
    return;
  }

  await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(sessionToken)));
}

export async function findAuthUser(db: Db, c: Context): Promise<AuthUser | null> {
  const bearer = c.req.header("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (bearer) {
    const [row] = await db
      .select({ user: users })
      .from(apiTokens)
      .innerJoin(users, eq(apiTokens.userId, users.id))
      .where(and(eq(apiTokens.tokenHash, hashToken(bearer)), isNull(apiTokens.revokedAt)));
    return row?.user ?? null;
  }

  const token = getCookie(c, sessionCookie);
  if (!token) {
    return null;
  }

  const [row] = await db
    .select({ user: users })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, new Date())));
  return row?.user ?? null;
}

export function getSessionToken(c: Context): string | undefined {
  return getCookie(c, sessionCookie);
}

export function setSessionCookie(c: Context, token: string): void {
  setCookie(c, sessionCookie, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "Lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export function requireAuth(db: Db): MiddlewareHandler<{ Variables: AuthVariables }> {
  return async (c, next) => {
    const user = await findAuthUser(db, c);
    if (!user) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    c.set("user", user);
    await next();
  };
}
