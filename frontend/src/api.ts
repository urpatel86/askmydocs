const BASE = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

export type Source = {
  ref: number;
  file: string;
  page: number;
  snippet: string;
};

export type AskResponse = { answer: string; sources: Source[] };
export type UploadResponse = { file: string; chunks_indexed: number };

async function parse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.detail) detail = String(body.detail);
    } catch {
      /* keep default message */
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export async function uploadPdf(file: File): Promise<UploadResponse> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${BASE}/upload`, { method: "POST", body: form });
  return parse<UploadResponse>(res);
}

export async function ask(question: string): Promise<AskResponse> {
  const res = await fetch(`${BASE}/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question }),
  });
  return parse<AskResponse>(res);
}
