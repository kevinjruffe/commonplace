import { describe, expect, it } from "vitest";
import { createQuoteSchema, slugifyTag } from "@commonplace/contracts";

describe("contracts", () => {
  it("normalizes tag slugs for reliable filtering", () => {
    expect(slugifyTag("  Literary Criticism  ")).toBe("literary-criticism");
  });

  it("validates quote creation input", () => {
    expect(createQuoteSchema.parse({ text: "Keep it.", tags: ["note"] })).toMatchObject({
      text: "Keep it.",
      tags: ["note"],
    });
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
});
