const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

/** Calls the Express API as the signed-in person. Errors are safe to show. */
async function request(path: string, token: string, init: RequestInit = {}) {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new Error("Can't reach the server. Check that it is running.");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error ?? "Something went wrong.");
  return body;
}

export type DocumentSummary = {
  id: string;
  title: string;
  version: {
    number: number;
    status: "queued" | "processing" | "ready" | "failed";
    message: string | null;
    pages: number | null;
    bytes: number;
  } | null;
};

export async function listDocuments(token: string): Promise<DocumentSummary[]> {
  return (await request("/api/documents", token)).documents;
}

/** Uploads a file, as a new document or as a newer version of one. */
export async function uploadDocument(
  token: string,
  file: File,
  replaces?: string,
): Promise<void> {
  const query = new URLSearchParams({ filename: file.name });
  if (replaces) query.set("replaces", replaces);
  await request(`/api/documents?${query}`, token, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: file,
  });
}

export async function deleteDocument(token: string, id: string): Promise<void> {
  await request(`/api/documents/${id}`, token, { method: "DELETE" });
}
