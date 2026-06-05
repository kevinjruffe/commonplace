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
    expect(() => createQuoteSchema.parse({ text: "", tags: [] })).toThrow(
      "String must contain at least 1 character(s)",
    );
  });
});
