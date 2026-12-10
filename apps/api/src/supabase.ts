import { createClient } from "@supabase/supabase-js";
import type { Passage } from "./chat/answer.js";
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

export type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources: {
    number: number;
    documentId: string;
    title: string;
    /** Null for files that have no real pages. */
    page: number | null;
    quote: string;
    /** True when the document has been replaced since. */
    outdated: boolean;
  }[];
};
export type Conversation = { id: string; title: string };

/** What the API needs from Supabase. Tests replace this with a fake. */
export type Backend = {
  /** Returns null when the token is missing, wrong or expired. */
  getUser(token: string): Promise<User | null>;
  listDocuments(token: string): Promise<DocumentSummary[]>;
  /** Finds the passages of the person's documents that fit a question best. */
  search(
    token: string,
    question: string,
    vector: number[],
    count: number,
  ): Promise<Passage[]>;
  listConversations(token: string): Promise<Conversation[]>;
  /** Returns null when the conversation isn't this person's. */
  getMessages(token: string, id: string): Promise<Message[] | null>;
  /** Where the current file of a document is stored, if it is theirs. */
  findFile(token: string, documentId: string): Promise<string | null>;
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
    pages: row.mime_type === PDF ? row.page_count : null,
    bytes: row.size_bytes,
  };
}

const PDF = "application/pdf";

/** A message as the database returns it. */
type MessageRow = {
  id: string;
  role: Message["role"];
  content: string;
  message_sources: {
    number: number;
    page: number;
    quote: string;
    document_versions: {
      is_current: boolean;
      mime_type: string;
      document_id: string;
      filename: string;
    };
  }[];
};

const toMessage = (row: MessageRow): Message => ({
  id: row.id,
  role: row.role,
  content: row.content,
  sources: row.message_sources
    .map(({ number, page, quote, document_versions: version }) => ({
      number,
      documentId: version.document_id,
      // The name of the version quoted, not of the one that replaced it.
      title: version.filename,
      page: version.mime_type === PDF ? page : null,
      quote,
      outdated: !version.is_current,
    }))
    .sort((a, b) => a.number - b.number),
});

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

    async search(token, question, vector, count) {
      const { data, error } = await clientFor(token).rpc("search_chunks", {
        query_text: question,
        query_embedding: JSON.stringify(vector),
        match_count: count,
      });
      if (error) throw new Error(`Search failed: ${error.code}`);
      type Row = {
        version_id: string;
        title: string;
        page: number;
        content: string;
      };
      return (data as Row[]).map((row) => ({
        versionId: row.version_id,
        title: row.title,
        page: row.page,
        content: row.content,
      }));
    },

    async listConversations(token) {
      const { data, error } = await clientFor(token)
        .from("conversations")
        .select("id, title")
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw new Error(`List chats failed: ${error.code}`);
      return data as Conversation[];
    },

    async getMessages(token, id) {
      const { data, error } = await clientFor(token)
        .from("conversations")
        .select(
          "messages(id, role, content, message_sources(number, page, quote, document_versions(is_current, mime_type, document_id, filename)))",
        )
        .eq("id", id)
        .order("created_at", { referencedTable: "messages" })
        .maybeSingle();
      if (error) throw new Error(`Read chat failed: ${error.code}`);
      if (!data) return null;
      return (data.messages as unknown as MessageRow[]).map(toMessage);
    },

    async findFile(token, documentId) {
      const { data, error } = await clientFor(token)
        .from("document_versions")
        .select("storage_path")
        .eq("document_id", documentId)
        .eq("is_current", true)
        .maybeSingle();
      if (error) throw new Error(`Find file failed: ${error.code}`);
      return (data?.storage_path as string | undefined) ?? null;
    },
  };
}
