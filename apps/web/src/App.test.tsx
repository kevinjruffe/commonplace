import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("loads the authenticated reader and requests a random quote by default", async () => {
    render(<App />);

    expect(await screen.findByText("The reader owns the quiet hour.")).toBeInTheDocument();
    expect(screen.getByText("Ada")).toBeInTheDocument();
    expect(requests("GET", "/me")).toHaveLength(1);
    expect(requests("GET", "/quotes/random?")).toHaveLength(1);
  });

  it("renders poetry line breaks without flattening the saved text", async () => {
    vi.mocked(fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/me")) {
        return json({ email: "reader@example.com" });
      }
      return json({
        ...quote,
        text: "First line\nSecond line\n\nFourth line",
      });
    });

    const { container } = render(<App />);

    await screen.findByText("First line Second line Fourth line");
    const blockquote = container.querySelector("blockquote");
    expect(blockquote).not.toBeNull();
    expect(blockquote?.textContent).toBe("First line\nSecond line\n\nFourth line");
  });

  it("loads the ordered library and exposes bounded sequential controls", async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Sequential" }));

    expect(await screen.findByText("1 / 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(requests("GET", "/quotes?order=oldest&limit=100")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByText("Second quote.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  it("supports keyboard navigation without moving beyond the list", async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Sequential" }));
    expect(await screen.findByText("1 / 2")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(screen.getByText("1 / 2")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(await screen.findByText("Second quote.")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByText("2 / 2")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(await screen.findByText("The reader owns the quiet hour.")).toBeInTheDocument();
  });

  it("opens search with the command shortcut", async () => {
    render(<App />);
    await screen.findByText("The reader owns the quiet hour.");

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });

    expect(screen.getByRole("dialog", { name: "Search library" })).toBeInTheDocument();
  });

  it("applies an author selected from search and reloads the random reader", async () => {
    render(<App />);
    fireEvent.click(await screen.findByLabelText("Search library"));
    fireEvent.change(screen.getByPlaceholderText("Search quotes, authors, tags, sources..."), {
      target: { value: "Ada" },
    });
    fireEvent.click(await screen.findByText("Author: Ada"));

    expect(await screen.findByRole("button", { name: "Author: Ada x" })).toBeInTheDocument();
    await waitFor(() => expect(requests("GET", "/quotes/random?author=Ada")).toHaveLength(1));
    expect(screen.queryByRole("dialog", { name: "Search library" })).not.toBeInTheDocument();
  });

  it("shows a quote selected directly from search without re-fetching it", async () => {
    render(<App />);
    await screen.findByText("The reader owns the quiet hour.");
    const randomRequestsBeforeSearch = requests("GET", "/quotes/random?").length;

    fireEvent.click(await screen.findByLabelText("Search library"));
    const searchDialog = screen.getByRole("dialog", { name: "Search library" });
    const input = screen.getByPlaceholderText("Search quotes, authors, tags, sources...");
    fireEvent.change(input, { target: { value: "Ada" } });
    fireEvent.click(await within(searchDialog).findByText("The reader owns the quiet hour."));

    expect(screen.queryByRole("dialog", { name: "Search library" })).not.toBeInTheDocument();
    expect(screen.getByText("The reader owns the quiet hour.")).toBeInTheDocument();
    expect(requests("GET", "/quotes/random?")).toHaveLength(randomRequestsBeforeSearch);
  });

  it("applies and clears source and tag filters selected from search", async () => {
    render(<App />);
    fireEvent.click(await screen.findByLabelText("Search library"));
    fireEvent.change(screen.getByPlaceholderText("Search quotes, authors, tags, sources..."), {
      target: { value: "Notebook" },
    });
    fireEvent.click(await screen.findByText("Source: Notebook"));
    const sourceFilter = await screen.findByRole("button", { name: "Source: Notebook x" });
    await waitFor(() => expect(requests("GET", "/quotes/random?source=Notebook")).toHaveLength(1));

    fireEvent.click(sourceFilter);
    await waitFor(() => expect(requests("GET", "/quotes/random?")).toHaveLength(2));
    fireEvent.click(screen.getByLabelText("Search library"));
    fireEvent.change(screen.getByPlaceholderText("Search quotes, authors, tags, sources..."), {
      target: { value: "Reading" },
    });
    fireEvent.click(await screen.findByText("Tag: Reading"));
    expect(await screen.findByRole("button", { name: "Tag: Reading x" })).toBeInTheDocument();
    await waitFor(() => expect(requests("GET", "/quotes/random?tag=reading")).toHaveLength(1));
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

  it("closes search with its Close button", async () => {
    render(<App />);
    fireEvent.click(await screen.findByLabelText("Search library"));
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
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

  it("creates a quote with parsed tags", async () => {
    render(<App />);
    fireEvent.click(await screen.findByLabelText("Add quote"));
    fireEvent.change(screen.getByLabelText("Quote text"), { target: { value: "New quote." } });
    fireEvent.change(screen.getByLabelText("Author"), { target: { value: "Grace" } });
    fireEvent.change(screen.getByLabelText("Source"), { target: { value: "Letters" } });
    fireEvent.change(screen.getByLabelText("Tags"), {
      target: { value: " wisdom, notes, " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    await waitFor(() =>
      expect(requests("POST", "/quotes")).toEqual([
        expect.objectContaining({
          body: JSON.stringify({
            text: "New quote.",
            author: "Grace",
            source: "Letters",
            tags: ["wisdom", "notes"],
          }),
        }),
      ]),
    );
    expect(await screen.findByText("New quote.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Add quote" })).not.toBeInTheDocument();
  });

  it("pre-fills and updates the selected quote", async () => {
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const url = String(input);
      if (init?.method === "PATCH") {
        return json({ ...quote, text: "Edited quote." });
      }
      if (url.endsWith("/me")) {
        return json({ email: "reader@example.com" });
      }
      if (url.includes("/quotes/random")) {
        return json(quote);
      }
      return json({ ok: true });
    });
    render(<App />);
    fireEvent.click(await screen.findByLabelText("Edit quote"));
    expect(screen.getByLabelText("Quote text")).toHaveValue(quote.text);
    expect(screen.getByLabelText("Author")).toHaveValue(quote.author);
    expect(screen.getByLabelText("Source")).toHaveValue(quote.source);
    expect(screen.getByLabelText("Tags")).toHaveValue("Reading");

    fireEvent.change(screen.getByLabelText("Quote text"), { target: { value: "Edited quote." } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(requests("PATCH", `/quotes/${quote.id}`)).toEqual([
        expect.objectContaining({
          body: JSON.stringify({
            text: "Edited quote.",
            author: "Ada",
            source: "Notebook",
            tags: ["Reading"],
          }),
        }),
      ]),
    );
    expect(await screen.findByText("Edited quote.")).toBeInTheDocument();
  });

  it("requires confirmation, deletes the selected quote, and loads a replacement", async () => {
    render(<App />);
    await screen.findByText(quote.text);
    const randomRequestsBeforeDelete = requests("GET", "/quotes/random?").length;
    fireEvent.click(await screen.findByLabelText("Delete quote"));

    const dialog = screen.getByRole("dialog", { name: "Delete quote" });
    expect(dialog).toBeInTheDocument();
    expect(requests("DELETE", `/quotes/${quote.id}`)).toHaveLength(0);

    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(requests("DELETE", `/quotes/${quote.id}`)).toHaveLength(1));
    await waitFor(() =>
      expect(requests("GET", "/quotes/random?")).toHaveLength(randomRequestsBeforeDelete + 1),
    );
    expect(screen.queryByRole("dialog", { name: "Delete quote" })).not.toBeInTheDocument();
  });

  it("does not delete when the delete confirmation is canceled", async () => {
    render(<App />);
    fireEvent.click(await screen.findByLabelText("Delete quote"));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("dialog", { name: "Delete quote" })).not.toBeInTheDocument();
    expect(requests("DELETE", `/quotes/${quote.id}`)).toHaveLength(0);
  });

  it("does not delete when the delete confirmation is dismissed with Escape", async () => {
    render(<App />);
    fireEvent.click(await screen.findByLabelText("Delete quote"));
    fireEvent.keyDown(screen.getByRole("dialog", { name: "Delete quote" }), { key: "Escape" });

    expect(screen.queryByRole("dialog", { name: "Delete quote" })).not.toBeInTheDocument();
    expect(requests("DELETE", `/quotes/${quote.id}`)).toHaveLength(0);
  });

  it("shows deletion errors and succeeds when the user retries", async () => {
    let deleteAttempts = 0;
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/me")) {
        return json({ email: "reader@example.com" });
      }
      if (url.includes("/quotes/random")) {
        return json(quote);
      }
      if (init?.method === "DELETE") {
        deleteAttempts += 1;
        return deleteAttempts === 1 ? json({ error: "Delete failed" }, 500) : json({ ok: true });
      }
      return json({ ok: true });
    });
    render(<App />);
    fireEvent.click(await screen.findByLabelText("Delete quote"));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    expect(await screen.findByText("Delete failed")).toBeInTheDocument();
    const retryButton = screen.getByRole("button", { name: "Delete" });
    expect(retryButton).toBeEnabled();

    fireEvent.click(retryButton);

    await waitFor(() => expect(requests("DELETE", `/quotes/${quote.id}`)).toHaveLength(2));
    expect(screen.queryByRole("dialog", { name: "Delete quote" })).not.toBeInTheDocument();
  });

  it("shows random and sequential loading errors", async () => {
    vi.mocked(fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/me")) {
        return json({ email: "reader@example.com" });
      }
      if (url.includes("/quotes/random")) {
        return json({ error: "No quotes found" }, 404);
      }
      if (url.includes("/quotes?")) {
        return json({ error: "Library unavailable" }, 503);
      }
      return json({ ok: true });
    });
    render(<App />);
    expect(await screen.findByText("No quotes yet.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sequential" }));
    expect(await screen.findByText("Library unavailable")).toBeInTheDocument();
  });
});

describe("Login", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("logs in and loads the reader", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.endsWith("/me")) {
          return json({ error: "Unauthorized" }, 401);
        }
        if (url.endsWith("/auth/login")) {
          return json({ ok: true });
        }
        return json(quote);
      }),
    );
    render(<App />);
    const emailInput = await screen.findByLabelText("Email");
    expect(emailInput).toHaveValue("");
    expect(emailInput).toHaveAttribute("placeholder", "reader@example.com");
    fireEvent.change(emailInput, {
      target: { value: "new-reader@example.com" },
    });
    fireEvent.change(await screen.findByLabelText("Password"), {
      target: { value: "password123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enter" }));

    expect(await screen.findByText("The reader owns the quiet hour.")).toBeInTheDocument();
    expect(requests("POST", "/auth/login")).toEqual([
      expect.objectContaining({
        body: JSON.stringify({
          email: "new-reader@example.com",
          password: "password123",
        }),
      }),
    ]);
  });

  it("shows login errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.endsWith("/me")
          ? json({ error: "Unauthorized" }, 401)
          : json({ error: "Invalid credentials" }, 401),
      ),
    );
    render(<App />);
    fireEvent.change(await screen.findByLabelText("Email"), {
      target: { value: "reader@example.com" },
    });
    fireEvent.change(await screen.findByLabelText("Password"), {
      target: { value: "wrong-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enter" }));

    expect(await screen.findByText("Invalid credentials")).toBeInTheDocument();
  });
});

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function requests(method: string, pathSuffix: string) {
  return vi
    .mocked(fetch)
    .mock.calls.filter(
      ([input, init]) => init?.method === method && String(input).endsWith(pathSuffix),
    )
    .map(([, init]) => init);
}
