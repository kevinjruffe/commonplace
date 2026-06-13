import { config } from "dotenv";
import { serve } from "@hono/node-server";
import type { Server } from "node:http";
import { createApp } from "./app.js";
import { createDb } from "./db/client.js";

config({ path: new URL("../../../.env", import.meta.url), quiet: true });

const port = Number(process.env.PORT ?? 8787);
const db = createDb();
const app = createApp(db);

const server = serve({ fetch: app.fetch, port }, (info) => {
  console.log(`\nCommonplace API listening on http://localhost:${info.port}\n`);
});

process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());

async function shutdown() {
  const httpServer = server as Server;
  httpServer.closeIdleConnections?.();
  httpServer.closeAllConnections?.();
  await new Promise<void>((resolve, reject) => {
    httpServer.close((error) => {
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    });
  });
  await db.close();
  process.exit(0);
}
