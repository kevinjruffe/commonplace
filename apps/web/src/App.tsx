import type { CreateQuoteInput, Quote } from "@commonplace/contracts";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Plus,
  Search,
  Shuffle,
  Trash2,
} from "lucide-react";
import type {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  SubmitEventHandler,
} from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import * as api from "./api";

export function App() {
  const [user, setUser] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("random");
  const [filter, setFilter] = useState<ReaderFilter>({});
  const [randomQuote, setRandomQuote] = useState<Quote | null>(null);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [index, setIndex] = useState(0);
  const [commandOpen, setCommandOpen] = useState(false);
  const [editorQuote, setEditorQuote] = useState<Quote | "new" | null>(null);
  const [deleteQuote, setDeleteQuote] = useState<Quote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sequentialQuote = quotes[index] ?? null;

  const loadRandom = useCallback(async () => {
    setError(null);
    try {
      setRandomQuote(await api.fetchRandomQuote(filterToParams(filter)));
    } catch (err) {
      setRandomQuote(null);
      setError(err instanceof Error ? err.message : "Could not load a quote");
    }
  }, [filter]);

  const loadSequential = useCallback(async () => {
    setError(null);
    try {
      const nextQuotes = await api.fetchQuotes(filterToParams(filter));
      setQuotes(nextQuotes);
      setIndex(0);
    } catch (err) {
      setQuotes([]);
      setError(err instanceof Error ? err.message : "Could not load quotes");
    }
  }, [filter]);

  useEffect(() => {
    api
      .getMe()
      .then((me) => setUser(me.email))
      .catch(() => setUser(null));
  }, []);

  useEffect(() => {
    if (user) {
      void loadRandom();
    }
  }, [loadRandom, user]);

  useEffect(() => {
    if (user && mode === "sequential") {
      void loadSequential();
    }
  }, [loadSequential, mode, user]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen(true);
      }
      if (mode === "sequential" && event.key === "ArrowRight") {
        setIndex((value) => Math.min(quotes.length - 1, value + 1));
      }
      if (mode === "sequential" && event.key === "ArrowLeft") {
        setIndex((value) => Math.max(0, value - 1));
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mode, quotes.length]);

  if (!user) {
    return <Login onLogin={setUser} />;
  }

  const activeQuote = mode === "random" ? randomQuote : sequentialQuote;

  return (
    <main className="shell">
      <header className="topbar">
        <button className="brand" onClick={() => setMode("random")} aria-label="Open random reader">
          <BookOpen size={18} />
          <span>Commonplace</span>
        </button>
        <div className="toolbar">
          <button onClick={() => setEditorQuote("new")} aria-label="Add quote" title="Add quote">
            <Plus size={18} />
          </button>
          <button
            onClick={() => setCommandOpen(true)}
            aria-label="Search library"
            title="Search library"
          >
            <Search size={18} />
          </button>
        </div>
      </header>

      <section className="reader">
        {filter.label && (
          <button className="filterPill" onClick={() => setFilter({})}>
            {filter.label} x
          </button>
        )}

        {error && <p className="empty">{error === "No quotes found" ? "No quotes yet." : error}</p>}
        {!error && activeQuote && (
          <QuoteView
            quote={activeQuote}
            onEdit={setEditorQuote}
            onDelete={() => setDeleteQuote(activeQuote)}
          />
        )}
        {!error && !activeQuote && <p className="empty">Add a quote to begin.</p>}

        <div className="readerActions">
          {mode === "random" ? (
            <button className="primary" onClick={loadRandom}>
              <Shuffle size={18} />
              Another
            </button>
          ) : (
            <>
              <button
                onClick={() => setIndex((value) => Math.max(0, value - 1))}
                disabled={index === 0}
              >
                <ChevronLeft size={18} />
                Previous
              </button>
              <span className="count">
                {quotes.length ? `${index + 1} / ${quotes.length}` : "0 / 0"}
              </span>
              <button
                onClick={() => setIndex((value) => Math.min(quotes.length - 1, value + 1))}
                disabled={index >= quotes.length - 1}
              >
                Next
                <ChevronRight size={18} />
              </button>
            </>
          )}
        </div>

        <div className="readerNav">
          <button className={mode === "random" ? "active" : ""} onClick={() => setMode("random")}>
            Random
          </button>
          <button
            className={mode === "sequential" ? "active" : ""}
            onClick={() => setMode("sequential")}
          >
            Sequential
          </button>
        </div>
      </section>

      {commandOpen && (
        <CommandDialog
          onClose={() => setCommandOpen(false)}
          onSelectFilter={(nextFilter) => {
            setFilter(nextFilter);
            setMode("random");
            setCommandOpen(false);
          }}
          onSelectQuote={(quote) => {
            setRandomQuote(quote);
            setMode("random");
            setCommandOpen(false);
          }}
        />
      )}
      {editorQuote && (
        <QuoteDialog
          quote={editorQuote === "new" ? null : editorQuote}
          onClose={() => setEditorQuote(null)}
          onSave={(quote) => {
            setRandomQuote(quote);
            setEditorQuote(null);
            if (mode === "sequential") {
              void loadSequential();
            }
          }}
        />
      )}
      {deleteQuote && (
        <DeleteQuoteDialog
          onClose={() => setDeleteQuote(null)}
          onConfirm={async () => {
            await handleDelete(deleteQuote);
            setDeleteQuote(null);
          }}
        />
      )}
    </main>
  );

  async function handleDelete(quote: Quote) {
    await api.removeQuote(quote.id);
    setRandomQuote(null);
    if (mode === "random") {
      await loadRandom();
    }
    if (mode === "sequential") {
      await loadSequential();
    }
  }
}

type Mode = "random" | "sequential";
type ReaderFilter = { tag?: string; author?: string; source?: string; label?: string };

function QuoteView({
  quote,
  onEdit,
  onDelete,
}: {
  quote: Quote;
  onEdit: (quote: Quote) => void;
  onDelete: () => void;
}) {
  const quoteSize = getQuoteSize(quote.text);

  return (
    <article className="quote" style={{ "--quote-size": quoteSize } as React.CSSProperties}>
      <div className="quoteContent">
        <blockquote>{quote.text}</blockquote>
        <footer>
          <span>{quote.author ?? "Unknown author"}</span>
          {quote.source && <cite>{quote.source}</cite>}
        </footer>
      </div>
      <div className="quoteTools">
        <button onClick={() => onEdit(quote)} aria-label="Edit quote" title="Edit quote">
          <Edit3 size={17} />
        </button>
        <button onClick={onDelete} aria-label="Delete quote" title="Delete quote">
          <Trash2 size={17} />
        </button>
      </div>
    </article>
  );
}

function getQuoteSize(text: string) {
  const length = text.trim().length;

  switch (true) {
    case length < 80:
      return "clamp(2.9rem, 7vw, 5.6rem)";
    case length < 180:
      return "clamp(2.35rem, 5.5vw, 4.4rem)";
    case length < 320:
      return "clamp(1.85rem, 4.2vw, 3.3rem)";
    default:
      return "clamp(1.45rem, 3.2vw, 2.35rem)";
  }
}

function Login({ onLogin }: { onLogin: (email: string) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const onSubmit: SubmitEventHandler<HTMLFormElement> = async (event) => {
    event.preventDefault();
    try {
      await api.login(email, password);
      onLogin(email);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not log in");
    }
  };

  return (
    <main className="login">
      <form onSubmit={onSubmit}>
        <h1>Commonplace</h1>
        <label>
          Email
          <input
            aria-label="Email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="reader@example.com"
            type="email"
            required
          />
        </label>
        <label>
          Password
          <input
            aria-label="Password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            type="password"
            minLength={8}
            required
          />
        </label>
        {error && <p className="formError">{error}</p>}
        <button className="primary">Enter</button>
      </form>
    </main>
  );
}

function CommandDialog(props: {
  onClose: () => void;
  onSelectFilter: (filter: ReaderFilter) => void;
  onSelectQuote: (quote: Quote) => void;
}) {
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<{
    quotes: Quote[];
    authors: string[];
    sources: string[];
    tags: { name: string; slug: string }[];
  }>({
    quotes: [],
    authors: [],
    sources: [],
    tags: [],
  });

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      if (query.trim()) {
        void api.search(query).then(setResult);
      }
    }, 150);
    return () => window.clearTimeout(timeout);
  }, [query]);

  function onKeyDown(event: ReactKeyboardEvent<HTMLDialogElement>) {
    if (event.key !== "Escape") {
      return;
    }
    event.preventDefault();
    props.onClose();
  }

  function onBackdropMouseDown(event: ReactMouseEvent<HTMLDialogElement>) {
    if (event.target !== event.currentTarget) {
      return;
    }
    props.onClose();
  }

  return (
    <dialog
      className="overlay"
      aria-label="Search library"
      onKeyDown={onKeyDown}
      onMouseDown={onBackdropMouseDown}
      open
    >
      <div className="command">
        <div className="searchBox">
          <input
            aria-label="Search library"
            autoFocus
            placeholder="Search quotes, authors, tags, sources..."
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        {result.quotes.map((quote) => (
          <button key={quote.id} className="commandRow" onClick={() => props.onSelectQuote(quote)}>
            <BookOpen size={17} /> {quote.text.slice(0, 100)}
          </button>
        ))}
        {result.authors.map((author) => (
          <button
            key={author}
            className="commandRow"
            onClick={() => props.onSelectFilter({ author, label: `Author: ${author}` })}
          >
            Author: {author}
          </button>
        ))}
        {result.sources.map((source) => (
          <button
            key={source}
            className="commandRow"
            onClick={() => props.onSelectFilter({ source, label: `Source: ${source}` })}
          >
            Source: {source}
          </button>
        ))}
        {result.tags.map((tag) => (
          <button
            key={tag.slug}
            className="commandRow"
            onClick={() => props.onSelectFilter({ tag: tag.slug, label: `Tag: ${tag.name}` })}
          >
            Tag: {tag.name}
          </button>
        ))}
        <button className="ghost" onClick={props.onClose}>
          Close
        </button>
      </div>
    </dialog>
  );
}

function QuoteDialog({
  quote,
  onClose,
  onSave,
}: {
  quote: Quote | null;
  onClose: () => void;
  onSave: (quote: Quote) => void;
}) {
  const [text, setText] = useState(quote?.text ?? "");
  const [author, setAuthor] = useState(quote?.author ?? "");
  const [source, setSource] = useState(quote?.source ?? "");
  const [tags, setTags] = useState(quote?.tags.map((tag) => tag.name).join(", ") ?? "");
  const payload = useMemo<CreateQuoteInput>(
    () => ({
      text,
      author,
      source,
      tags: tags
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
    }),
    [author, source, tags, text],
  );

  const onSubmit: SubmitEventHandler<HTMLFormElement> = async (event) => {
    event.preventDefault();
    onSave(quote ? await api.updateQuote(quote.id, payload) : await api.createQuote(payload));
  };

  function onKeyDown(event: ReactKeyboardEvent<HTMLDialogElement>) {
    if (event.key !== "Escape") {
      return;
    }
    event.preventDefault();
    onClose();
  }

  function onBackdropMouseDown(event: ReactMouseEvent<HTMLDialogElement>) {
    if (event.target !== event.currentTarget) {
      return;
    }
    onClose();
  }

  return (
    <dialog
      className="overlay"
      aria-label={quote ? "Edit quote" : "Add quote"}
      onKeyDown={onKeyDown}
      onMouseDown={onBackdropMouseDown}
      open
    >
      <form className="editor" onSubmit={onSubmit}>
        <textarea
          aria-label="Quote text"
          autoFocus
          value={text}
          onChange={(event) => setText(event.target.value)}
          required
        />
        <div className="fieldGrid">
          <input
            aria-label="Author"
            placeholder="Author"
            value={author}
            onChange={(event) => setAuthor(event.target.value)}
          />
          <input
            aria-label="Source"
            placeholder="Source"
            value={source}
            onChange={(event) => setSource(event.target.value)}
          />
        </div>
        <input
          aria-label="Tags"
          placeholder="Tags, separated by commas"
          value={tags}
          onChange={(event) => setTags(event.target.value)}
        />
        <div className="dialogActions">
          <button type="button" className="ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="primary">{quote ? "Save" : "Add"}</button>
        </div>
      </form>
    </dialog>
  );
}

function DeleteQuoteDialog({
  onClose,
  onConfirm,
}: {
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit: SubmitEventHandler<HTMLFormElement> = async (event) => {
    event.preventDefault();
    setError(null);
    setIsDeleting(true);
    try {
      await onConfirm();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete quote");
      setIsDeleting(false);
    }
  };

  function onKeyDown(event: ReactKeyboardEvent<HTMLDialogElement>) {
    if (event.key !== "Escape") {
      return;
    }
    event.preventDefault();
    if (!isDeleting) {
      onClose();
    }
  }

  function onBackdropMouseDown(event: ReactMouseEvent<HTMLDialogElement>) {
    if (event.target !== event.currentTarget || isDeleting) {
      return;
    }
    onClose();
  }

  return (
    <dialog
      className="overlay"
      aria-label="Delete quote"
      onKeyDown={onKeyDown}
      onMouseDown={onBackdropMouseDown}
      open
    >
      <form className="confirm" onSubmit={onSubmit}>
        <h2>Delete quote?</h2>
        <p>This will permanently remove this quote from your library.</p>
        {error && <p className="formError">{error}</p>}
        <div className="dialogActions">
          <button type="button" className="ghost" onClick={onClose} disabled={isDeleting}>
            Cancel
          </button>
          <button className="danger" disabled={isDeleting}>
            {isDeleting ? "Deleting..." : "Delete"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function filterToParams(filter: ReaderFilter): URLSearchParams {
  const params = new URLSearchParams();
  if (filter.tag) {
    params.set("tag", filter.tag);
  }
  if (filter.author) {
    params.set("author", filter.author);
  }
  if (filter.source) {
    params.set("source", filter.source);
  }
  return params;
}
