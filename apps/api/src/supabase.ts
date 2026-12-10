import { createClient } from "@supabase/supabase-js";
import type { Config } from "./config.js";
import { HttpError } from "./errors.js";

export type User = { id: string; email: string };

export type DocumentSummary = {
  id: string;
  title: string;
  createdAt: string;
  /** Null while the first upload hasn't finished. */
  version: {
    number: number;
    status: "queued" | "processing" | "ready" | "failed";
    /** Why it failed, or what to know about a file that is ready. */
    message: string | null;
    pages: number | null;
    bytes: number;
  } | null;
};

/** What the API needs from Supabase. Tests replace this with a fake. */
export type Backend = {
  /** Returns null when the token is missing, wrong or expired. */
  getUser(token: string): Promise<User | null>;
  listDocuments(token: string): Promise<DocumentSummary[]>;
};

type VersionRow = {
  version_no: number;
  status: string;
  error: string | null;
  page_count: number | null;
  size_bytes: number;
  mime_type: string;
};

function toVersion(row: VersionRow | undefined): DocumentSummary["version"] {
  if (!row) return null;
  return {
    number: row.version_no,
    status: row.status as NonNullable<DocumentSummary["version"]>["status"],
    message: row.error,
    // Only PDFs have real pages.
    pages: row.mime_type === "application/pdf" ? row.page_count : null,
    bytes: row.size_bytes,
  };
}

export function createBackend(config: Config): Backend {
  // Uses the person's own token, so Row Level Security limits every query to
  // their rows. The secret key is never used here.
  function clientFor(token: string) {
    if (!config.SUPABASE_URL || !config.SUPABASE_PUBLISHABLE_KEY) {
      throw new HttpError(503, "The server isn't connected to Supabase yet.");
    }
    return createClient(config.SUPABASE_URL, config.SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
  }

  return {
    async getUser(token) {
      const { data, error } = await clientFor(token).auth.getUser(token);
      if (data.user) return { id: data.user.id, email: data.user.email ?? "" };
      const status = error?.status ?? 0;
      if (status >= 400 && status < 500 && status !== 429) return null;
      throw new HttpError(503, "Login can't be checked right now. Try again.");
    },

    async listDocuments(token) {
      const { data, error } = await clientFor(token)
        .from("documents")
        .select(
          "id, title, created_at, document_versions(version_no, status, error, page_count, size_bytes, mime_type)",
        )
        .eq("document_versions.is_current", true)
        .order("created_at", { ascending: false });
      if (error?.code === "PGRST205" || error?.code === "42P01") {
        throw new HttpError(
          503,
          "The database isn't set up yet. Run supabase/schema.sql.",
        );
      }
      if (error) throw new Error(`List documents failed: ${error.code}`);
      return data.map((doc) => ({
        id: doc.id,
        title: doc.title,
        createdAt: doc.created_at,
        version: toVersion(doc.document_versions[0]),
      }));
    },
  };
}
