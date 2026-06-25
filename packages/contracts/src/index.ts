import { z } from "zod";

const tagListSchema = z.array(z.string().trim().min(1).max(80)).max(32);
const quoteInputSchema = z.object({
  text: z.string().trim().min(1).max(5000),
  author: z.string().trim().max(240).optional().nullable(),
  source: z.string().trim().max(500).optional().nullable(),
  tags: tagListSchema,
});

export const tagSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  slug: z.string(),
});

export const quoteSchema = z.object({
  id: z.string().uuid(),
  text: z.string(),
  author: z.string().nullable(),
  source: z.string().nullable(),
  tags: z.array(tagSchema),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const quoteFilterSchema = z.object({
  tag: z.string().optional(),
  author: z.string().optional(),
  source: z.string().optional(),
});

export const listQuotesQuerySchema = quoteFilterSchema.extend({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
  order: z.enum(["oldest", "newest"]).default("oldest"),
});

export const createQuoteSchema = quoteInputSchema.extend({
  tags: tagListSchema.default([]),
});

export const updateQuoteSchema = quoteInputSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, "At least one field must be provided");

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(200),
});

export const createTokenSchema = z.object({
  name: z.string().trim().min(1).max(120),
});

export const apiTokenSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  token: z.string(),
  createdAt: z.string().datetime(),
});

export const searchResultSchema = z.object({
  quotes: z.array(quoteSchema),
  authors: z.array(z.string()),
  sources: z.array(z.string()),
  tags: z.array(tagSchema),
});

export type ApiToken = z.infer<typeof apiTokenSchema>;
export type CreateQuoteInput = z.infer<typeof createQuoteSchema>;
export type ListQuotesQuery = z.infer<typeof listQuotesQuerySchema>;
export type Quote = z.infer<typeof quoteSchema>;
export type QuoteFilters = z.infer<typeof quoteFilterSchema>;
export type SearchResult = z.infer<typeof searchResultSchema>;
export type Tag = z.infer<typeof tagSchema>;
export type UpdateQuoteInput = z.infer<typeof updateQuoteSchema>;

export function normalizeTagName(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

export function slugifyTag(value: string): string {
  return normalizeTagName(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
