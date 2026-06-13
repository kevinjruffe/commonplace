import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
        if (url.endsWith("/me")) {
          return json({ email: "reader@example.com" });
        }
        if (url.includes("/quotes/random")) {
          return json(quote);
        }
        if (url.includes("/quotes?")) {
          return json([
            quote,
            { ...quote, id: "99999999-9999-4999-8999-999999999999", text: "Second quote." },
          ]);
        }
        if (url.includes("/search")) {
          return json({
            quotes: [quote],
            authors: ["Ada"],
            sources: ["Notebook"],
            tags: quote.tags,
          });
        }
        if (url.endsWith("/quotes") && init?.method === "POST") {
          return json({ ...quote, text: "New quote." }, 201);
        }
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
    fireEvent.click(await screen.findByLabelText("Search library"));
    expect(screen.queryByText("Add quote")).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Search quotes, authors, tags, sources..."), {
      target: { value: "Ada" },
    });
    fireEvent.click(await screen.findByText("Author: Ada"));
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(expect.stringContaining("author=Ada"), expect.anything()),
    );
    expect(screen.queryByRole("dialog", { name: "Search library" })).not.toBeInTheDocument();
  });

  it("closes the search dialog when Escape is pressed", async () => {
    render(<App />);
    fireEvent.click(await screen.findByLabelText("Search library"));
    fireEvent.keyDown(screen.getByPlaceholderText("Search quotes, authors, tags, sources..."), {
      key: "Escape",
    });
    expect(screen.queryByRole("dialog", { name: "Search library" })).not.toBeInTheDocument();
  });

  it("closes the search dialog when the backdrop is clicked", async () => {
    render(<App />);
    fireEvent.click(await screen.findByLabelText("Search library"));
    fireEvent.mouseDown(screen.getByRole("dialog", { name: "Search library" }));
    expect(screen.queryByRole("dialog", { name: "Search library" })).not.toBeInTheDocument();
  });

  it("closes the quote form when Escape is pressed", async () => {
    render(<App />);
    fireEvent.click(await screen.findByLabelText("Add quote"));
    fireEvent.keyDown(screen.getByLabelText("Quote text"), { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Add quote" })).not.toBeInTheDocument();
  });

  it("closes the quote form when the backdrop is clicked", async () => {
    render(<App />);
    fireEvent.click(await screen.findByLabelText("Add quote"));
    fireEvent.mouseDown(screen.getByRole("dialog", { name: "Add quote" }));
    expect(screen.queryByRole("dialog", { name: "Add quote" })).not.toBeInTheDocument();
  });

  it("asks for confirmation before deleting a quote", async () => {
    render(<App />);
    fireEvent.click(await screen.findByLabelText("Delete quote"));

    const dialog = screen.getByRole("dialog", { name: "Delete quote" });
    expect(dialog).toBeInTheDocument();
    expect(deleteRequests()).toHaveLength(0);

    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(deleteRequests()).toHaveLength(1));
  });

  it("does not delete when the delete confirmation is canceled", async () => {
    render(<App />);
    fireEvent.click(await screen.findByLabelText("Delete quote"));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("dialog", { name: "Delete quote" })).not.toBeInTheDocument();
    expect(deleteRequests()).toHaveLength(0);
  });

  it("does not delete when the delete confirmation is dismissed with Escape", async () => {
    render(<App />);
    fireEvent.click(await screen.findByLabelText("Delete quote"));
    fireEvent.keyDown(screen.getByRole("dialog", { name: "Delete quote" }), { key: "Escape" });

    expect(screen.queryByRole("dialog", { name: "Delete quote" })).not.toBeInTheDocument();
    expect(deleteRequests()).toHaveLength(0);
  });
});

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function deleteRequests() {
  return vi
    .mocked(fetch)
    .mock.calls.filter(([, init]) => init?.method === "DELETE");
}
