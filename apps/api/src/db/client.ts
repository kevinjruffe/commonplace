import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema.js";

export type Db = ReturnType<typeof createDb>;

export function createDb(
  databaseUrl = process.env.DATABASE_URL ??
    "postgres://commonplace:commonplace@localhost:5432/commonplace",
) {
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required");
  }

  const pool = new pg.Pool({ connectionString: databaseUrl });
  return Object.assign(drizzle(pool, { schema }), {
    close: () => pool.end(),
  });
}
