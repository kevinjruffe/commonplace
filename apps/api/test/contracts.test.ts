import { describe, expect, it } from "vitest";
import {
  createQuoteSchema,
  listQuotesQuerySchema,
  slugifyTag,
  updateQuoteSchema,
} from "@commonplace/contracts";

describe("API request contracts", () => {
  it("normalizes tag slugs for reliable filtering", () => {
    expect(slugifyTag("  Literary Criticism  ")).toBe("literary-criticism");
    expect(slugifyTag("Café & Essays")).toBe("caf-essays");
  });

  it("trims quote creation input and supplies an empty tag list by default", () => {
    expect(
      createQuoteSchema.parse({
        text: "  Keep it.  ",
        author: "  Ada  ",
        source: "  Notebook  ",
      }),
    ).toEqual({
      text: "Keep it.",
      author: "Ada",
      source: "Notebook",
      tags: [],
    });
  });

  it("preserves internal quote line breaks while trimming outer whitespace", () => {
    expect(
      createQuoteSchema.parse({
        text: "  First line\nSecond line\n\nFourth line  ",
      }).text,
    ).toBe("First line\nSecond line\n\nFourth line");
  });

  it("rejects empty quote text with a field-specific validation issue", () => {
    const invalidQuote = createQuoteSchema.safeParse({ text: "", tags: [] });

    expect(invalidQuote.success).toBe(false);
    if (invalidQuote.success) {
      throw new Error("Expected quote validation to fail.");
    }
    expect(invalidQuote.error.issues).toContainEqual(
      expect.objectContaining({
        code: "too_small",
        minimum: 1,
        path: ["text"],
      }),
    );
  });

  it("preserves omitted fields in quote updates and rejects empty patches", () => {
    expect(updateQuoteSchema.parse({ text: "  Changed  " })).toEqual({ text: "Changed" });
    expect(updateQuoteSchema.parse({ tags: [] })).toEqual({ tags: [] });
    expect(updateQuoteSchema.safeParse({}).success).toBe(false);
  });

  it("coerces pagination values and applies stable list defaults", () => {
    expect(listQuotesQuerySchema.parse({ limit: "10", offset: "2", order: "newest" })).toEqual({
      limit: 10,
      offset: 2,
      order: "newest",
    });
    expect(listQuotesQuerySchema.parse({})).toEqual({
      limit: 50,
      offset: 0,
      order: "oldest",
    });
    expect(listQuotesQuerySchema.safeParse({ limit: "101" }).success).toBe(false);
  });
});
