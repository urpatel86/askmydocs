# AskMyDocs

Upload PDFs and ask questions in plain English. Every answer cites the exact passages it came from, and the app says "I don't know" when the documents don't contain the answer.

**Demo video:** [add your Loom / YouTube link here]

<!-- Add a screenshot or GIF here: ![AskMyDocs demo](docs/demo.gif) -->

## Why I built this

Retrieval-Augmented Generation (RAG) is one of the most common requests I see from teams adding AI to their products. I built AskMyDocs end to end to show how I approach it in practice: grounded answers, traceable sources, and an architecture that can grow from a local prototype to a production service.

## Features

- Drag-and-drop PDF upload with page-aware indexing
- Question answering restricted to the uploaded documents
- Clickable citations that jump to the source passage (file, page, snippet)
- Clear error states (model not running, no text in PDF, nothing uploaded yet)
- Runs fully offline with a free local model, or with Claude through an API key

## Architecture

```
PDF ──> extract text per page ──> overlapping chunks ──> local embeddings ──> vector store (Chroma)

Question ──> embedding ──> top-k similar chunks ──> LLM prompt (answer only from context, cite [n])
                                                          │
                                         React UI <── answer + sources
```

| Layer | Choice |
|---|---|
| Frontend | React, TypeScript, Vite |
| Backend | Python, FastAPI |
| Embeddings | sentence-transformers (all-MiniLM-L6-v2), runs on CPU |
| Vector store | Chroma (persistent, embedded) |
| LLM | Ollama (default, free, local) or Claude via API |

## Run it locally

**Requirements:** Python 3.10-3.12, Node.js 18+, and [Ollama](https://ollama.com/download).

```bash
# 1. Pull a local model (once)
ollama pull llama3.2

# 2. Backend
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env             # Windows: copy .env.example .env
python -m uvicorn main:app --reload

# 3. Frontend (new terminal)
cd frontend
npm install
npm run dev                      # http://localhost:5173
```

On low-memory machines, use a smaller model: `ollama pull llama3.2:1b` and set `OLLAMA_MODEL=llama3.2:1b` in `backend/.env`.

To use Claude instead, set `LLM_PROVIDER=anthropic`, `ANTHROPIC_API_KEY`, and `pip install anthropic`.

## Design decisions

- **Chunking:** about 200 words with 40 words of overlap, split per page so every citation can point to a page number. Smaller chunks improve precision, larger ones keep more context.
- **Grounded prompting:** the model is told to answer only from the numbered passages and to say it doesn't know otherwise. This is the main defense against hallucinated answers.
- **Local-first:** embeddings and the default LLM run on the user's machine, so no document leaves it. The LLM call sits behind a single `generate()` function, so swapping providers is a small change.
- **Chroma for now:** zero-setup and fine for a demo. The vector store is isolated in the backend, so moving to Weaviate or pgvector is a contained change.

## Known limitations

- Scanned PDFs without a text layer are not supported (no OCR yet)
- A single shared collection, with no per-user separation or authentication
- Answers are not streamed, so the UI waits for the full response
- Small local models are less accurate than hosted ones

## How I would take this to production

1. Authentication and per-user or per-tenant collections
2. Asynchronous ingestion through a queue (large PDFs, retries, progress reporting)
3. Streaming responses over server-sent events
4. Managed vector database (Weaviate or pgvector) with metadata filtering
5. Hybrid search (keyword + vector) and re-ranking for better retrieval
6. An evaluation set to measure answer quality and catch regressions
7. Caching, rate limiting, and cost and latency monitoring
8. Containerized deployment (Docker) with CI/CD on AWS or Azure

## About me

I'm Urvish Patel, a software architect with 16+ years of experience and a former CTO, building scalable SaaS and cloud-native systems. I'm available for part-time and freelance work in full-stack development, architecture, and GenAI integration.

[LinkedIn](#) · [urpatel86@outlook.com](mailto:urpatel86@outlook.com)