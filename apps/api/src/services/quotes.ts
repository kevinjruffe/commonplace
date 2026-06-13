import {
  normalizeTagName,
  slugifyTag,
  type CreateQuoteInput,
  type ListQuotesQuery,
  type Quote,
  type QuoteFilters,
  type UpdateQuoteInput,
} from "@commonplace/contracts";
import { and, asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { quoteTags, quotes, tags, touchUpdatedAt } from "../db/schema.js";

type QuoteRow = typeof quotes.$inferSelect;
type TagRow = typeof tags.$inferSelect;

export async function createQuote(db: Db, userId: string, input: CreateQuoteInput): Promise<Quote> {
  const [quote] = await db
    .insert(quotes)
    .values({
      userId,
      text: input.text,
      author: emptyToNull(input.author),
      source: emptyToNull(input.source),
    })
    .returning();

  await replaceQuoteTags(db, userId, quote.id, input.tags);
  return getQuote(db, userId, quote.id) as Promise<Quote>;
}

export async function updateQuote(
  db: Db,
  userId: string,
  id: string,
  input: UpdateQuoteInput,
): Promise<Quote | null> {
  const values: Partial<typeof quotes.$inferInsert> = {
    updatedAt: touchUpdatedAt as unknown as Date,
  };
  if ("text" in input) {
    values.text = input.text;
  }
  if ("author" in input) {
    values.author = emptyToNull(input.author);
  }
  if ("source" in input) {
    values.source = emptyToNull(input.source);
  }

  const [quote] = await db
    .update(quotes)
    .set(values)
    .where(and(eq(quotes.id, id), eq(quotes.userId, userId)))
    .returning();
  if (!quote) {
    return null;
  }

  if (input.tags) {
    await replaceQuoteTags(db, userId, id, input.tags);
  }

  return getQuote(db, userId, id);
}

export async function deleteQuote(db: Db, userId: string, id: string): Promise<boolean> {
  const deleted = await db
    .delete(quotes)
    .where(and(eq(quotes.id, id), eq(quotes.userId, userId)))
    .returning({ id: quotes.id });
  return deleted.length > 0;
}

export async function getQuote(db: Db, userId: string, id: string): Promise<Quote | null> {
  const rows = await db
    .select()
    .from(quotes)
    .where(and(eq(quotes.id, id), eq(quotes.userId, userId)))
    .limit(1);
  return rows[0] ? hydrateQuotes(db, rows).then((items) => items[0] ?? null) : null;
}

export async function listQuotes(db: Db, userId: string, query: ListQuotesQuery): Promise<Quote[]> {
  const conditions = await quoteConditions(db, userId, query);
  const rows = await db
    .select()
    .from(quotes)
    .where(and(...conditions))
    .orderBy(query.order === "newest" ? desc(quotes.createdAt) : asc(quotes.createdAt))
    .limit(query.limit)
    .offset(query.offset);
  return hydrateQuotes(db, rows);
}

export async function randomQuote(
  db: Db,
  userId: string,
  filters: QuoteFilters,
): Promise<Quote | null> {
  const conditions = await quoteConditions(db, userId, filters);
  const rows = await db
    .select()
    .from(quotes)
    .where(and(...conditions))
    .orderBy(sql`random()`)
    .limit(1);
  return rows[0] ? hydrateQuotes(db, rows).then((items) => items[0] ?? null) : null;
}

export async function searchLibrary(db: Db, userId: string, term: string) {
  const pattern = `%${term}%`;
  const quoteRows = await db
    .select()
    .from(quotes)
    .where(
      and(
        eq(quotes.userId, userId),
        or(
          ilike(quotes.text, pattern),
          ilike(quotes.author, pattern),
          ilike(quotes.source, pattern),
        ),
      ),
    )
    .orderBy(desc(quotes.updatedAt))
    .limit(12);
  const authorRows = await db
    .selectDistinct({ value: quotes.author })
    .from(quotes)
    .where(and(eq(quotes.userId, userId), ilike(quotes.author, pattern)))
    .limit(8);
  const sourceRows = await db
    .selectDistinct({ value: quotes.source })
    .from(quotes)
    .where(and(eq(quotes.userId, userId), ilike(quotes.source, pattern)))
    .limit(8);
  const tagRows = await db
    .select()
    .from(tags)
    .where(and(eq(tags.userId, userId), or(ilike(tags.name, pattern), ilike(tags.slug, pattern))))
    .limit(12);

  return {
    quotes: await hydrateQuotes(db, quoteRows),
    authors: authorRows.map((row) => row.value).filter(Boolean),
    sources: sourceRows.map((row) => row.value).filter(Boolean),
    tags: tagRows.map(formatTag),
  };
}

async function quoteConditions(db: Db, userId: string, filters: QuoteFilters) {
  const conditions = [eq(quotes.userId, userId)];
  if (filters.author) {
    conditions.push(eq(quotes.author, filters.author));
  }
  if (filters.source) {
    conditions.push(eq(quotes.source, filters.source));
  }
  if (filters.tag) {
    const slug = slugifyTag(filters.tag);
    const tagged = await db
      .select({ quoteId: quoteTags.quoteId })
      .from(quoteTags)
      .innerJoin(tags, eq(quoteTags.tagId, tags.id))
      .where(and(eq(tags.userId, userId), eq(tags.slug, slug)));
    conditions.push(
      inArray(
        quotes.id,
        tagged.map((row) => row.quoteId),
      ),
    );
  }
  return conditions;
}

async function replaceQuoteTags(
  db: Db,
  userId: string,
  quoteId: string,
  rawTags: string[],
): Promise<void> {
  const normalized = [
    ...new Map(rawTags.map((tag) => [slugifyTag(tag), normalizeTagName(tag)])).entries(),
  ].filter(([slug]) => slug);
  await db.delete(quoteTags).where(eq(quoteTags.quoteId, quoteId));
  if (normalized.length === 0) {
    return;
  }

  const tagRows: TagRow[] = [];
  for (const [slug, name] of normalized) {
    const [tag] = await db
      .insert(tags)
      .values({ userId, name, slug })
      .onConflictDoUpdate({ target: [tags.userId, tags.slug], set: { name } })
      .returning();
    tagRows.push(tag);
  }

  await db
    .insert(quoteTags)
    .values(tagRows.map((tag) => ({ quoteId, tagId: tag.id })))
    .onConflictDoNothing();
}

async function hydrateQuotes(db: Db, rows: QuoteRow[]): Promise<Quote[]> {
  if (rows.length === 0) {
    return [];
  }

  const tagRows = await db
    .select({ quoteId: quoteTags.quoteId, tag: tags })
    .from(quoteTags)
    .innerJoin(tags, eq(quoteTags.tagId, tags.id))
    .where(
      inArray(
        quoteTags.quoteId,
        rows.map((row) => row.id),
      ),
    );
  const tagsByQuote = new Map<string, ReturnType<typeof formatTag>[]>();
  for (const row of tagRows) {
    tagsByQuote.set(row.quoteId, [...(tagsByQuote.get(row.quoteId) ?? []), formatTag(row.tag)]);
  }

  return rows.map((row) => ({
    id: row.id,
    text: row.text,
    author: row.author,
    source: row.source,
    tags: tagsByQuote.get(row.id) ?? [],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}

function emptyToNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function formatTag(tag: TagRow) {
  return { id: tag.id, name: tag.name, slug: tag.slug };
}
