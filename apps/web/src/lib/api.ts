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

/** Free hosting puts a quiet server to sleep. This starts it early. */
export function wakeServer() {
  fetch(`${API_URL}/api/health`).catch(() => {});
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

/**
 * Uploads a file, as a new document or as a newer version of one.
 * `onProgress` hears how much has been sent, from 0 to 1.
 */
export function uploadDocument(
  token: string,
  file: File,
  replaces?: string,
  onProgress?: (share: number) => void,
): Promise<void> {
  const query = new URLSearchParams({ filename: file.name });
  if (replaces) query.set("replaces", replaces);
  // fetch can't report upload progress, so this uses XMLHttpRequest.
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", `${API_URL}/api/documents?${query}`);
    request.setRequestHeader("Authorization", `Bearer ${token}`);
    request.setRequestHeader("Content-Type", "application/octet-stream");
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded / event.total);
    };
    request.upload.onload = () => onProgress?.(1);
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) return resolve();
      let message: string | undefined;
      try {
        message = JSON.parse(request.responseText).error;
      } catch {}
      reject(new Error(message ?? "Something went wrong."));
    };
    request.onerror = () =>
      reject(new Error("Can't reach the server. Check that it is running."));
    request.send(file);
  });
}

/** The contents of a document's current file. */
export async function fetchFile(
  token: string,
  id: string,
): Promise<ArrayBuffer> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/documents/${id}/content`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new Error("Can't reach the server. Check that it is running.");
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.error ?? "Something went wrong.");
  }
  return res.arrayBuffer();
}

export async function deleteDocument(token: string, id: string): Promise<void> {
  await request(`/api/documents/${id}`, token, { method: "DELETE" });
}

export async function fileLink(token: string, id: string): Promise<string> {
  return (await request(`/api/documents/${id}/file`, token)).url;
}

export type Source = {
  number: number;
  documentId: string;
  title: string;
  page: number | null;
  quote: string;
  outdated: boolean;
};
export type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources: Source[];
};
export type ChatSummary = { id: string; title: string };

export async function listChats(token: string): Promise<ChatSummary[]> {
  return (await request("/api/chats", token)).conversations;
}

export async function getChat(token: string, id: string): Promise<Message[]> {
  return (await request(`/api/chats/${id}`, token)).messages;
}

/** Gives a chat a new name, saved for next time. */
export async function renameChat(
  token: string,
  id: string,
  title: string,
): Promise<void> {
  await request(`/api/chats/${id}`, token, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title }),
  });
}

export async function deleteChat(token: string, id: string): Promise<void> {
  await request(`/api/chats/${id}`, token, { method: "DELETE" });
}

/** Asks a question. Returns the whole chat, including the new answer. */
export async function askQuestion(
  token: string,
  question: string,
  conversationId: string | null,
): Promise<{ conversationId: string; messages: Message[] }> {
  return request("/api/chats", token, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question, conversationId }),
  });
}
