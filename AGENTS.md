# Repository Guidelines

## Project Structure & Module Organization

This is a private npm workspace app. Root-level config includes `package.json`, `tsconfig.base.json`, `playwright.config.ts`, `drizzle.config.ts`, `Dockerfile`, and `docker-compose.yml`.

- `apps/api`: Hono API, auth, database access, quote routes, and API tests in `apps/api/test`.
- `apps/web`: React + Vite frontend, styles, component tests, and Playwright smoke tests in `apps/web/test/e2e`.
- `packages/contracts`: shared Zod/OpenAPI schemas and TypeScript contracts used by both apps.
- `drizzle`: generated SQL migrations and Drizzle metadata.

## Build, Test, and Development Commands

- `npm install`: install workspace dependencies.
- `docker compose up -d db`: start the local Postgres database.
- `npm run db:migrate`: apply Drizzle migrations to the configured database.
- `npm run dev`: run API and web dev servers together. Web defaults to `http://localhost:5173`; API defaults to `http://localhost:8787`.
- `npm run build`: build all workspaces.
- `npm run typecheck`: build contracts first, then run TypeScript checks across workspaces.
- `npm run test`: run Vitest suites for workspaces.
- `npm run test:e2e`: run Playwright end-to-end tests.

## Coding Style & Naming Conventions

Use TypeScript ESM throughout. Keep imports organized at the top, and in TS files prefer exported declarations near the top of the file while relying on hoisting where practical. Match the existing two-space indentation, double quotes, semicolons, and React function component style. Use `PascalCase` for components and types, `camelCase` for functions and variables, and route/database names that mirror the domain language (`quotes`, `apiTokens`, `sessions`).

Keep Swagger and OpenAPI definitions current with API behavior. When adding, removing, or changing API routes, register documented routes through the OpenAPI helpers where practical and update shared contract schemas so `/openapi.json` and the Swagger UI stay accurate.

## Testing Guidelines

Use Vitest for unit and contract-level tests, with `*.test.ts` or `*.test.tsx` names colocated under each workspace’s `src` or `test` area. Use Playwright for browser smoke coverage under `apps/web/test/e2e`. Before opening a PR, run `npm run typecheck`, `npm run test`, and `npm run test:e2e` when UI behavior or routing changes.

## Commit & Pull Request Guidelines

Recent commits use short, imperative summaries such as `use node 24 and update README` and `cleanup Dockerfile and dep organization`. Keep commit subjects concise and focused on one change.

PRs should include a clear description, test results, linked issues when applicable, and screenshots or short recordings for visible UI changes. Note any required database migration, environment variable, or deployment change.

## Security & Configuration Tips

Copy `.env.example` for local configuration. Do not commit real secrets from `.env`. Runtime deployment requires `DATABASE_URL` and `SESSION_SECRET`; local development also depends on Postgres being available before running migrations.
