import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

const quote = {
  id: "77777777-7777-4777-8777-777777777777",
  text: "The reader owns the quiet hour.",
  author: "Ada",
  source: "Notebook",
  tags: [{ id: "88888888-8888-4888-8888-888888888888", name: "Reading", slug: "reading" }],
  createdAt: new Date(0).toISOString(),
  updatedAt: new Date(0).toISOString(),
};

describe("App", () => {
  beforeEach(() => {
    cleanup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.endsWith("/me")) return json({ email: "reader@example.com" });
        if (url.includes("/quotes/random")) return json(quote);
        if (url.includes("/quotes?"))
          return json([
            quote,
            { ...quote, id: "99999999-9999-4999-8999-999999999999", text: "Second quote." },
          ]);
        if (url.includes("/search"))
          return json({
            quotes: [quote],
            authors: ["Ada"],
            sources: ["Notebook"],
            tags: quote.tags,
          });
        if (url.endsWith("/quotes") && init?.method === "POST")
          return json({ ...quote, text: "New quote." }, 201);
        return json({ ok: true });
      }),
    );
  });

  it("loads a random quote by default", async () => {
    render(<App />);
    expect(await screen.findByText("The reader owns the quiet hour.")).toBeInTheDocument();
    expect(screen.getByText("Ada")).toBeInTheDocument();
  });

  it("supports sequential reading", async () => {
    render(<App />);
    fireEvent.click(await screen.findByText("Sequential"));
    expect(await screen.findByText("1 / 2")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Next"));
    expect(await screen.findByText("Second quote.")).toBeInTheDocument();
  });

  it("opens command search and filters by author", async () => {
    render(<App />);
    fireEvent.click(await screen.findByLabelText("Open command search"));
    fireEvent.change(screen.getByPlaceholderText("Search quotes, authors, tags, sources..."), {
      target: { value: "Ada" },
    });
    fireEvent.click(await screen.findByText("Author: Ada"));
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(expect.stringContaining("author=Ada"), expect.anything()),
    );
  });
});

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
}
