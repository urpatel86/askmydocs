"""AskMyDocs backend: upload PDFs, ask questions, get cited answers (RAG)."""
import os
import uuid

import chromadb
import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from pypdf import PdfReader
from sentence_transformers import SentenceTransformer

load_dotenv()

CHUNK_WORDS = 200      # tune: smaller = more precise, larger = more context
CHUNK_OVERLAP = 40
TOP_K = 5

# LLM_PROVIDER=ollama (free, local, default) or anthropic (needs an API key)
PROVIDER = os.getenv("LLM_PROVIDER", "ollama")
OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "llama3.2")
CLAUDE_MODEL = os.getenv("CLAUDE_MODEL", "claude-sonnet-5-5")

app = FastAPI(title="AskMyDocs")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)

embedder = SentenceTransformer("all-MiniLM-L6-v2")  # small, runs on CPU
chroma = chromadb.PersistentClient(path="./chroma_data")
collection = chroma.get_or_create_collection("docs")


def generate(system: str, user: str) -> str:
    """Send the prompt to the configured LLM and return the answer text."""
    if PROVIDER == "anthropic":
        import anthropic  # optional dependency

        msg = anthropic.Anthropic().messages.create(
            model=CLAUDE_MODEL,
            max_tokens=1000,
            system=system,
            messages=[{"role": "user", "content": user}],
        )
        return msg.content[0].text

    try:
        r = httpx.post(
            f"{OLLAMA_URL}/api/chat",
            json={
                "model": OLLAMA_MODEL,
                "stream": False,
                "messages": [
                    {"role": "system", "content": system},
                    {"role": "user", "content": user},
                ],
            },
            timeout=300,  # first request loads the model and can be slow
        )
    except httpx.ConnectError:
        raise HTTPException(
            503, "Ollama is not running. Start the Ollama app, then try again."
        )
    if r.status_code == 404:
        raise HTTPException(
            503, f"Model not found. Run: ollama pull {OLLAMA_MODEL}"
        )
    r.raise_for_status()
    return r.json()["message"]["content"]


def chunk_text(text: str) -> list[str]:
    words = text.split()
    step = CHUNK_WORDS - CHUNK_OVERLAP
    return [
        " ".join(words[i : i + CHUNK_WORDS])
        for i in range(0, len(words), step)
        if words[i : i + CHUNK_WORDS]
    ]


class Question(BaseModel):
    question: str


@app.get("/health")
def health():
    return {"status": "ok", "chunks_indexed": collection.count()}


@app.post("/upload")
async def upload(file: UploadFile = File(...)):
    if not file.filename.lower().endswith(".pdf"):
        raise HTTPException(400, "Only PDF files are supported")

    reader = PdfReader(file.file)
    ids, texts, metas = [], [], []
    for page_no, page in enumerate(reader.pages, start=1):
        for chunk in chunk_text(page.extract_text() or ""):
            ids.append(str(uuid.uuid4()))
            texts.append(chunk)
            metas.append({"source": file.filename, "page": page_no})

    if not texts:
        raise HTTPException(422, "No extractable text found (scanned PDF?)")

    embeddings = embedder.encode(texts).tolist()
    collection.add(ids=ids, documents=texts, embeddings=embeddings, metadatas=metas)
    return {"file": file.filename, "chunks_indexed": len(texts)}


@app.post("/ask")
def ask(body: Question):
    if collection.count() == 0:
        raise HTTPException(400, "Upload a document first")

    q_emb = embedder.encode([body.question]).tolist()
    hits = collection.query(query_embeddings=q_emb, n_results=TOP_K)
    docs, metas = hits["documents"][0], hits["metadatas"][0]

    context = "\n\n".join(
        f"[{i + 1}] ({m['source']}, p.{m['page']})\n{d}"
        for i, (d, m) in enumerate(zip(docs, metas))
    )
    system = (
        "Answer ONLY using the numbered context passages. Cite sources like [1], [2]. "
        "If the answer is not in the context, say you don't know."
    )
    answer = generate(system, f"Context:\n{context}\n\nQuestion: {body.question}")
    return {
        "answer": answer,
        "sources": [
            {"ref": i + 1, "file": m["source"], "page": m["page"], "snippet": d[:200]}
            for i, (d, m) in enumerate(zip(docs, metas))
        ],
    }
