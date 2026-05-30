# Commonplace

A private quote collection app with a reader-first React interface, Hono API, Postgres persistence, Drizzle migrations, cookie sessions, bearer API tokens, and OpenAPI docs.

## Quick Start

```sh
npm install
docker compose up -d db
npm run db:migrate
npm run dev
```

Open `http://localhost:5173`. The API listens on `http://localhost:8787`.

## Defaults

The first browser login creates the single local user when no users exist. This keeps v1 private and portable without adding an invite flow.

## Useful Scripts

```sh
npm run test
npm run typecheck
npm run build
npm run test:e2e
```

## Deployment

The Dockerfile builds the npm workspace and runs the Hono API, serving the built React app as static assets. It only requires `DATABASE_URL` and `SESSION_SECRET` at runtime.
