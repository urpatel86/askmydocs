import { useEffect, useRef, useState } from "react";
import { ask, uploadPdf, type Source } from "./api";

type Message =
  | { role: "user"; text: string }
  | { role: "assistant"; text: string; sources: Source[] }
  | { role: "error"; text: string };

type IndexedDoc = { name: string; chunks: number };
type Active = { msg: number; ref: number } | null;

function AnswerText({
  text,
  msgIndex,
  onCite,
}: {
  text: string;
  msgIndex: number;
  onCite: (msg: number, ref: number) => void;
}) {
  // Turn "[2]" markers into buttons that jump to the matching source.
  const parts = text.split(/(\[\d+\])/g);
  return (
    <p className="answer">
      {parts.map((part, i) => {
        const m = part.match(/^\[(\d+)\]$/);
        if (!m) return <span key={i}>{part}</span>;
        const ref = Number(m[1]);
        return (
          <button
            key={i}
            className="cite"
            onClick={() => onCite(msgIndex, ref)}
            aria-label={`Show source ${ref}`}
          >
            {ref}
          </button>
        );
      })}
    </p>
  );
}

export default function App() {
  const [docs, setDocs] = useState<IndexedDoc[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [uploading, setUploading] = useState(false);
  const [asking, setAsking] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [active, setActive] = useState<Active>(null);
  const [uploadError, setUploadError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, asking]);

  async function handleFiles(list: FileList | null) {
    if (!list?.length) return;
    setUploadError("");
    setUploading(true);
    for (const file of Array.from(list)) {
      try {
        const res = await uploadPdf(file);
        setDocs((d) => [...d, { name: res.file, chunks: res.chunks_indexed }]);
      } catch (e) {
        setUploadError(`${file.name}: ${(e as Error).message}`);
      }
    }
    setUploading(false);
    if (fileInput.current) fileInput.current.value = "";
  }

  async function send() {
    const question = input.trim();
    if (!question || asking) return;
    setInput("");
    setActive(null);
    setMessages((m) => [...m, { role: "user", text: question }]);
    setAsking(true);
    try {
      const res = await ask(question);
      setMessages((m) => [
        ...m,
        { role: "assistant", text: res.answer, sources: res.sources },
      ]);
    } catch (e) {
      setMessages((m) => [...m, { role: "error", text: (e as Error).message }]);
    } finally {
      setAsking(false);
    }
  }

  function cite(msg: number, ref: number) {
    setActive({ msg, ref });
    document
      .getElementById(`src-${msg}-${ref}`)
      ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  return (
    <div className="layout">
      <aside className="shelf">
        <h1>AskMyDocs</h1>
        <p className="lede">Ask questions about your PDFs. Every answer shows where it came from.</p>

        <div
          className={`drop ${dragOver ? "over" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            handleFiles(e.dataTransfer.files);
          }}
        >
          <input
            ref={fileInput}
            id="file"
            type="file"
            accept="application/pdf"
            multiple
            hidden
            onChange={(e) => handleFiles(e.target.files)}
          />
          <label htmlFor="file" className="drop-label" tabIndex={0}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && fileInput.current?.click()}>
            {uploading ? "Indexing…" : "Drop PDFs here or choose files"}
          </label>
        </div>
        {uploadError && <p className="error" role="alert">{uploadError}</p>}

        <h2>Indexed documents</h2>
        {docs.length === 0 ? (
          <p className="muted">Nothing indexed yet. Add a PDF to begin.</p>
        ) : (
          <ul className="docs">
            {docs.map((d, i) => (
              <li key={i}>
                <span className="doc-name">{d.name}</span>
                <span className="muted">{d.chunks} passages</span>
              </li>
            ))}
          </ul>
        )}
      </aside>

      <main className="reader">
        <div className="thread" aria-live="polite">
          {messages.length === 0 && (
            <div className="empty">
              <p className="empty-title">What do you want to know?</p>
              <p className="muted">
                Upload a contract, report or paper, then ask something like
                “What are the payment terms?”
              </p>
            </div>
          )}

          {messages.map((m, i) => {
            if (m.role === "user")
              return <p key={i} className="question">{m.text}</p>;
            if (m.role === "error")
              return <p key={i} className="error" role="alert">{m.text}</p>;
            return (
              <section key={i} className="reply">
                <AnswerText text={m.text} msgIndex={i} onCite={cite} />
                {m.sources.length > 0 && (
                  <ol className="sources">
                    {m.sources.map((s) => {
                      const on = active?.msg === i && active.ref === s.ref;
                      return (
                        <li key={s.ref} id={`src-${i}-${s.ref}`} className={on ? "on" : ""}>
                          <span className="src-meta">
                            [{s.ref}] {s.file}, page {s.page}
                          </span>
                          <mark>{s.snippet}…</mark>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </section>
            );
          })}
          {asking && <p className="muted">Reading your documents…</p>}
          <div ref={bottom} />
        </div>

        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={docs.length ? "Ask a question" : "Add a PDF first, then ask a question"}
            aria-label="Your question"
          />
          <button type="submit" disabled={asking || !input.trim()}>
            Ask
          </button>
        </form>
      </main>
    </div>
  );
}
