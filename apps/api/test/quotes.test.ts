import { describe, expect, it } from "vitest";
import {
  createQuote,
  deleteQuote,
  getQuote,
  listQuotes,
  randomQuote,
  searchLibrary,
  updateQuote,
} from "../src/services/quotes.js";
import { createFakeDb } from "./fake-db.js";

const createdAt = new Date("2026-01-01T00:00:00.000Z");
const updatedAt = new Date("2026-01-02T00:00:00.000Z");
const userId = "11111111-1111-4111-8111-111111111111";
const quoteId = "22222222-2222-4222-8222-222222222222";
const quoteRow = {
  id: quoteId,
  userId,
  text: "Keep it.",
  author: "Ada",
  source: "Notebook",
  createdAt,
  updatedAt,
};
const tagRow = {
  id: "33333333-3333-4333-8333-333333333333",
  userId,
  name: "Reading",
  slug: "reading",
  createdAt,
};

describe("quote services", () => {
  it("creates a quote, normalizes tags, and hydrates the result", async () => {
    const fake = createFakeDb([
      { operation: "insert", value: [quoteRow] },
      { operation: "delete", value: [] },
      { operation: "insert", value: [tagRow] },
      { operation: "insert", value: [] },
      { operation: "select", value: [quoteRow] },
      { operation: "select", value: [{ quoteId, tag: tagRow }] },
    ]);

    const result = await createQuote(fake.db as never, userId, {
      text: quoteRow.text,
      author: " Ada ",
      source: " Notebook ",
      tags: [" Reading ", "Reading"],
    });

    expect(result).toEqual({
      id: quoteId,
      text: quoteRow.text,
      author: "Ada",
      source: "Notebook",
      tags: [{ id: tagRow.id, name: tagRow.name, slug: tagRow.slug }],
      createdAt: createdAt.toISOString(),
      updatedAt: updatedAt.toISOString(),
    });
    const quoteValues = fake.calls[0].methods.find(([method]) => method === "values")?.[1][0];
    expect(quoteValues).toEqual({
      userId,
      text: quoteRow.text,
      author: "Ada",
      source: "Notebook",
    });
    const tagValues = fake.calls[2].methods.find(([method]) => method === "values")?.[1][0];
    expect(tagValues).toEqual({ userId, name: "Reading", slug: "reading" });
    const relationValues = fake.calls[3].methods.find(([method]) => method === "values")?.[1][0];
    expect(relationValues).toEqual([{ quoteId, tagId: tagRow.id }]);
    expect(fake.remaining()).toBe(0);
  });

  it("stores blank optional fields as null and skips tag inserts", async () => {
    const row = { ...quoteRow, author: null, source: null };
    const fake = createFakeDb([
      { operation: "insert", value: [row] },
      { operation: "delete", value: [] },
      { operation: "select", value: [row] },
      { operation: "select", value: [] },
    ]);

    const result = await createQuote(fake.db as never, userId, {
      text: row.text,
      author: " ",
      source: null,
      tags: [],
    });

    expect(result.author).toBeNull();
    expect(result.source).toBeNull();
    expect(result.tags).toEqual([]);
    const quoteValues = fake.calls[0].methods.find(([method]) => method === "values")?.[1][0];
    expect(quoteValues).toEqual({
      userId,
      text: row.text,
      author: null,
      source: null,
    });
    expect(fake.db.insert).toHaveBeenCalledOnce();
    expect(fake.remaining()).toBe(0);
  });

  it("updates supplied quote fields and replaces tags", async () => {
    const changed = { ...quoteRow, text: "Changed", author: null };
    const fake = createFakeDb([
      { operation: "update", value: [changed] },
      { operation: "delete", value: [] },
      { operation: "insert", value: [tagRow] },
      { operation: "insert", value: [] },
      { operation: "select", value: [changed] },
      { operation: "select", value: [{ quoteId, tag: tagRow }] },
    ]);

    const result = await updateQuote(fake.db as never, userId, quoteId, {
      text: "Changed",
      author: "",
      source: "Notebook",
      tags: ["Reading"],
    });

    expect(result).toEqual({
      id: quoteId,
      text: "Changed",
      author: null,
      source: "Notebook",
      tags: [{ id: tagRow.id, name: tagRow.name, slug: tagRow.slug }],
      createdAt: createdAt.toISOString(),
      updatedAt: updatedAt.toISOString(),
    });
    const changedValues = fake.calls[0].methods.find(([method]) => method === "set")?.[1][0] as {
      text: string;
      author: string | null;
      source: string | null;
      updatedAt: unknown;
    };
    expect(changedValues).toMatchObject({
      text: "Changed",
      author: null,
      source: "Notebook",
    });
    expect(changedValues.updatedAt).toBeDefined();
    expect(fake.calls[1].operation).toBe("delete");
    expect(fake.remaining()).toBe(0);
  });

  it("does not replace tags when an update omits the tags field", async () => {
    const changed = { ...quoteRow, text: "Changed" };
    const fake = createFakeDb([
      { operation: "update", value: [changed] },
      { operation: "select", value: [changed] },
      { operation: "select", value: [{ quoteId, tag: tagRow }] },
    ]);

    const result = await updateQuote(fake.db as never, userId, quoteId, { text: "Changed" });

    expect(result?.tags).toEqual([{ id: tagRow.id, name: tagRow.name, slug: tagRow.slug }]);
    expect(fake.db.delete).not.toHaveBeenCalled();
    expect(fake.db.insert).not.toHaveBeenCalled();
    expect(fake.remaining()).toBe(0);
  });

  it("clears all tags when an update supplies an empty tag list", async () => {
    const fake = createFakeDb([
      { operation: "update", value: [quoteRow] },
      { operation: "delete", value: [] },
      { operation: "select", value: [quoteRow] },
      { operation: "select", value: [] },
    ]);

    const result = await updateQuote(fake.db as never, userId, quoteId, { tags: [] });

    expect(result?.tags).toEqual([]);
    expect(fake.db.delete).toHaveBeenCalledOnce();
    expect(fake.db.insert).not.toHaveBeenCalled();
    expect(fake.remaining()).toBe(0);
  });

  it("returns null when updating a missing quote", async () => {
    const fake = createFakeDb([{ operation: "update", value: [] }]);

    await expect(updateQuote(fake.db as never, userId, quoteId, { text: "Changed" })).resolves.toBe(
      null,
    );
    expect(fake.db.delete).not.toHaveBeenCalled();
    expect(fake.db.select).not.toHaveBeenCalled();
  });

  it("deletes existing quotes and reports missing quotes", async () => {
    const existing = createFakeDb([{ operation: "delete", value: [{ id: quoteId }] }]);
    const missing = createFakeDb([{ operation: "delete", value: [] }]);

    await expect(deleteQuote(existing.db as never, userId, quoteId)).resolves.toBe(true);
    await expect(deleteQuote(missing.db as never, userId, quoteId)).resolves.toBe(false);
    expect(existing.calls[0].methods.map(([method]) => method)).toEqual(["where", "returning"]);
    expect(missing.calls[0].methods.map(([method]) => method)).toEqual(["where", "returning"]);
  });

  it("gets and hydrates a quote or returns null", async () => {
    const existing = createFakeDb([
      { operation: "select", value: [quoteRow] },
      { operation: "select", value: [] },
    ]);
    const missing = createFakeDb([{ operation: "select", value: [] }]);

    await expect(getQuote(existing.db as never, userId, quoteId)).resolves.toMatchObject({
      id: quoteId,
      tags: [],
    });
    await expect(getQuote(missing.db as never, userId, quoteId)).resolves.toBeNull();
    expect(missing.db.select).toHaveBeenCalledOnce();
  });

  it("lists quotes with filters, exact pagination, and hydrated tags", async () => {
    const fake = createFakeDb([
      { operation: "select", value: [{ quoteId }] },
      { operation: "select", value: [quoteRow] },
      { operation: "select", value: [{ quoteId, tag: tagRow }] },
    ]);

    const result = await listQuotes(fake.db as never, userId, {
      author: "Ada",
      source: "Notebook",
      tag: "Reading",
      limit: 10,
      offset: 2,
      order: "newest",
    });

    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      id: quoteId,
      text: quoteRow.text,
      author: quoteRow.author,
      source: quoteRow.source,
      tags: [{ id: tagRow.id, name: tagRow.name, slug: tagRow.slug }],
      createdAt: createdAt.toISOString(),
      updatedAt: updatedAt.toISOString(),
    });
    expect(fake.calls[1].methods.map(([method]) => method)).toEqual([
      "from",
      "where",
      "orderBy",
      "limit",
      "offset",
    ]);
    expect(fake.calls[1].methods.find(([method]) => method === "limit")?.[1]).toEqual([10]);
    expect(fake.calls[1].methods.find(([method]) => method === "offset")?.[1]).toEqual([2]);
    expect(fake.remaining()).toBe(0);
  });

  it("associates hydrated tags with the correct quote", async () => {
    const secondQuote = {
      ...quoteRow,
      id: "44444444-4444-4444-8444-444444444444",
      text: "Second",
    };
    const secondTag = {
      ...tagRow,
      id: "55555555-5555-4555-8555-555555555555",
      name: "Work",
      slug: "work",
    };
    const fake = createFakeDb([
      { operation: "select", value: [quoteRow, secondQuote] },
      {
        operation: "select",
        value: [
          { quoteId: secondQuote.id, tag: secondTag },
          { quoteId, tag: tagRow },
        ],
      },
    ]);

    const result = await listQuotes(fake.db as never, userId, {
      limit: 50,
      offset: 0,
      order: "oldest",
    });

    expect(result.map(({ id, tags }) => ({ id, tags }))).toEqual([
      { id: quoteId, tags: [{ id: tagRow.id, name: "Reading", slug: "reading" }] },
      { id: secondQuote.id, tags: [{ id: secondTag.id, name: "Work", slug: "work" }] },
    ]);
  });

  it("returns an empty list without issuing a tag hydration query", async () => {
    const fake = createFakeDb([{ operation: "select", value: [] }]);

    await expect(
      listQuotes(fake.db as never, userId, { limit: 50, offset: 0, order: "oldest" }),
    ).resolves.toEqual([]);
    expect(fake.db.select).toHaveBeenCalledOnce();
  });

  it("returns random quotes and handles an empty library", async () => {
    const existing = createFakeDb([
      { operation: "select", value: [quoteRow] },
      { operation: "select", value: [] },
    ]);
    const empty = createFakeDb([{ operation: "select", value: [] }]);

    await expect(randomQuote(existing.db as never, userId, {})).resolves.toMatchObject({
      id: quoteId,
    });
    await expect(randomQuote(empty.db as never, userId, {})).resolves.toBeNull();
    expect(empty.db.select).toHaveBeenCalledOnce();
  });

  it("searches quotes and distinct metadata", async () => {
    const fake = createFakeDb([
      { operation: "select", value: [quoteRow] },
      { operation: "selectDistinct", value: [{ value: "Ada" }, { value: null }] },
      { operation: "selectDistinct", value: [{ value: "Notebook" }] },
      { operation: "select", value: [tagRow] },
      { operation: "select", value: [{ quoteId, tag: tagRow }] },
    ]);

    const result = await searchLibrary(fake.db as never, userId, "read");

    expect(result).toEqual({
      quotes: [
        {
          id: quoteId,
          text: quoteRow.text,
          author: quoteRow.author,
          source: quoteRow.source,
          tags: [{ id: tagRow.id, name: tagRow.name, slug: tagRow.slug }],
          createdAt: createdAt.toISOString(),
          updatedAt: updatedAt.toISOString(),
        },
      ],
      authors: ["Ada"],
      sources: ["Notebook"],
      tags: [{ id: tagRow.id, name: "Reading", slug: "reading" }],
    });
    expect(fake.remaining()).toBe(0);
  });
});
