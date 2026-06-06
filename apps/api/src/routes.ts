import {
  createQuoteSchema,
  createTokenSchema,
  listQuotesQuerySchema,
  loginSchema,
  quoteFilterSchema,
  updateQuoteSchema,
} from "@commonplace/contracts";
import { createRoute, z } from "@hono/zod-openapi";

export const openApiDocument = {
  openapi: "3.0.0" as const,
  info: { title: "Commonplace API", version: "0.1.0" },
  tags: [
    { name: "System", description: "Operational endpoints" },
    { name: "Auth", description: "Browser session authentication" },
    { name: "Tokens", description: "API token management" },
    { name: "Quotes", description: "Quote library operations" },
    { name: "Search", description: "Library search" },
  ],
};

export const searchQuerySchema = z.object({ q: z.string().trim().optional() });
export const uuidParamSchema = z.object({ id: z.string().uuid() });

export const healthRoute = createRoute({
  method: "get",
  path: "/health",
  tags: ["System"],
  responses: { 200: { description: "Health check" } },
});

export const loginRoute = createRoute({
  method: "post",
  path: "/auth/login",
  tags: ["Auth"],
  request: { body: { content: { "application/json": { schema: loginSchema } } } },
  responses: {
    200: { description: "Logged in" },
    401: { description: "Invalid credentials" },
  },
});

export const logoutRoute = createRoute({
  method: "post",
  path: "/auth/logout",
  tags: ["Auth"],
  responses: { 200: { description: "Logged out" }, 401: { description: "Unauthorized" } },
});

export const meRoute = createRoute({
  method: "get",
  path: "/me",
  tags: ["Auth"],
  responses: { 200: { description: "Current user" }, 401: { description: "Unauthorized" } },
});

export const createTokenRoute = createRoute({
  method: "post",
  path: "/tokens",
  tags: ["Tokens"],
  request: { body: { content: { "application/json": { schema: createTokenSchema } } } },
  responses: { 201: { description: "API token created" }, 401: { description: "Unauthorized" } },
});

export const listQuotesRoute = createRoute({
  method: "get",
  path: "/quotes",
  tags: ["Quotes"],
  request: { query: listQuotesQuerySchema },
  responses: { 200: { description: "Quotes" }, 401: { description: "Unauthorized" } },
});

export const createQuoteRoute = createRoute({
  method: "post",
  path: "/quotes",
  tags: ["Quotes"],
  request: { body: { content: { "application/json": { schema: createQuoteSchema } } } },
  responses: { 201: { description: "Quote created" }, 401: { description: "Unauthorized" } },
});

export const randomQuoteRoute = createRoute({
  method: "get",
  path: "/quotes/random",
  tags: ["Quotes"],
  request: { query: quoteFilterSchema },
  responses: { 200: { description: "Random quote" }, 404: { description: "No quote" } },
});

export const searchRoute = createRoute({
  method: "get",
  path: "/search",
  tags: ["Search"],
  request: { query: searchQuerySchema },
  responses: { 200: { description: "Search results" }, 401: { description: "Unauthorized" } },
});

export const getQuoteRoute = createRoute({
  method: "get",
  path: "/quotes/{id}",
  tags: ["Quotes"],
  request: { params: uuidParamSchema },
  responses: {
    200: { description: "Quote" },
    401: { description: "Unauthorized" },
    404: { description: "Not found" },
  },
});

export const updateQuoteRoute = createRoute({
  method: "patch",
  path: "/quotes/{id}",
  tags: ["Quotes"],
  request: {
    params: uuidParamSchema,
    body: { content: { "application/json": { schema: updateQuoteSchema } } },
  },
  responses: {
    200: { description: "Quote updated" },
    401: { description: "Unauthorized" },
    404: { description: "Not found" },
  },
});

export const deleteQuoteRoute = createRoute({
  method: "delete",
  path: "/quotes/{id}",
  tags: ["Quotes"],
  request: { params: uuidParamSchema },
  responses: {
    200: { description: "Quote deleted" },
    401: { description: "Unauthorized" },
    404: { description: "Not found" },
  },
});

export const deleteTokenRoute = createRoute({
  method: "delete",
  path: "/tokens/{id}",
  tags: ["Tokens"],
  request: { params: uuidParamSchema },
  responses: { 200: { description: "API token revoked" }, 401: { description: "Unauthorized" } },
});
