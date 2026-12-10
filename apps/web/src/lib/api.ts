const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

/** Calls the Express API as the signed-in person. Errors are safe to show. */
export async function apiGet<T>(path: string, token: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new Error("Can't reach the server. Check that it is running.");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error ?? "Something went wrong.");
  return body as T;
}
