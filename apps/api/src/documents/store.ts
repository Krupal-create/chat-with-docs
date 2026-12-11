// Document storage. Uses the Supabase secret key, which skips Row Level
// Security, so every function that a person can trigger takes their user id
// from the verified login and filters by it.
import { createClient } from "@supabase/supabase-js";
import type { Source } from "../chat/answer.js";
import type { Config } from "../config.js";
import { HttpError } from "../errors.js";
import { MIME_TYPES } from "./file-kind.js";
import type { FileKind } from "./types.js";

const BUCKET = "documents";
export const MAX_DOCUMENTS = 50;

export type Upload = {
  userId: string;
  /** The document this is a newer version of, if any. */
  replaces: string | null;
  filename: string;
  kind: FileKind;
  data: Buffer;
};
export type ClaimedVersion = {
  id: string;
  userId: string;
  title: string;
  kind: FileKind;
  storagePath: string;
  attempts: number;
};
export type SavedChunk = {
  index: number;
  page: number;
  content: string;
  embedding: number[];
};

export type Exchange = {
  userId: string;
  /** Null to start a new conversation. */
  conversationId: string | null;
  question: string;
  answer: string;
  sources: Source[];
};

const changed = () =>
  new HttpError(409, "A document changed while I was answering. Ask again.");

type Failure = { code?: string; message: string } | null;

/** Errors name the step and a code only, never the document's contents. */
function check(step: string, error: Failure) {
  if (!error) return;
  if (error.code === "PGRST202" || error.code === "PGRST205")
    throw new HttpError(
      503,
      "The database isn't set up yet. Run supabase/schema.sql.",
    );
  throw new Error(`${step} failed (${error.code ?? "storage"})`);
}

export function createStore(config: Config) {
  if (!config.SUPABASE_URL || !config.SUPABASE_SECRET_KEY) return null;
  const db = createClient(config.SUPABASE_URL, config.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const files = () => db.storage.from(BUCKET);

  /** Removes files that belong to nothing any more. */
  async function removeFiles() {
    const { data, error } = await db
      .from("file_deletions")
      .select("storage_path")
      .limit(100);
    check("List deleted files", error);
    const paths = (data ?? []).map((row) => row.storage_path as string);
    if (paths.length === 0) return;
    const removed = await files().remove(paths);
    check("Delete files", removed.error);
    const done = await db
      .from("file_deletions")
      .delete()
      .in("storage_path", paths);
    check("Finish deleting files", done.error);
  }

  return {
    // ------------------------------------------------- called by people

    async upload({ userId, replaces, filename, kind, data }: Upload) {
      if (!replaces) {
        const { count, error } = await db
          .from("documents")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId);
        check("Count documents", error);
        if ((count ?? 0) >= MAX_DOCUMENTS)
          throw new HttpError(
            409,
            `You can have ${MAX_DOCUMENTS} documents. Delete one to add another.`,
          );
      }
      const begun = await db
        .rpc("begin_upload", {
          p_user_id: userId,
          p_document_id: replaces,
          p_title: filename,
          p_filename: filename,
          p_mime_type: MIME_TYPES[kind],
          p_size_bytes: data.length,
        })
        .single<{ id: string; document_id: string; storage_path: string }>();
      if (begun.error?.message.includes("document not found"))
        throw new HttpError(404, "That document no longer exists.");
      check("Start upload", begun.error);
      const version = begun.data!;

      try {
        const stored = await files().upload(version.storage_path, data, {
          contentType: MIME_TYPES[kind],
        });
        check("Store file", stored.error);
        const finished = await db.rpc("finish_upload", {
          p_user_id: userId,
          p_version_id: version.id,
        });
        check("Finish upload", finished.error);
      } catch (error) {
        // Leave nothing half-done behind.
        await files().remove([version.storage_path]);
        await db.from("document_versions").delete().eq("id", version.id);
        if (!replaces)
          await db.from("documents").delete().eq("id", version.document_id);
        throw error;
      }

      if (replaces) {
        const renamed = await db
          .from("documents")
          .update({ title: filename })
          .eq("id", replaces)
          .eq("user_id", userId);
        check("Rename document", renamed.error);
        // The old file can never be used again.
        const old = await db
          .from("document_versions")
          .select("storage_path")
          .eq("document_id", replaces)
          .eq("is_current", false)
          .neq("status", "uploading");
        check("Find old versions", old.error);
        const queued = await db
          .from("file_deletions")
          .upsert(old.data ?? [], { ignoreDuplicates: true });
        check("Remove old versions", queued.error);
        await removeFiles();
      }
      return version.document_id;
    },

    async deleteDocument(userId: string, documentId: string) {
      const { data, error } = await db
        .from("documents")
        .delete()
        .eq("id", documentId)
        .eq("user_id", userId)
        .select("id");
      check("Delete document", error);
      if (!data || data.length === 0)
        throw new HttpError(404, "That document no longer exists.");
      // The document is gone already. If this fails, it is tried again.
      await removeFiles().catch(() => {});
    },

    /** The contents of a stored file. */
    async readFile(storagePath: string): Promise<Buffer> {
      const { data, error } = await files().download(storagePath);
      check("Read file", error);
      return Buffer.from(await data!.arrayBuffer());
    },

    /** A link to a file that works for one minute. */
    async fileLink(storagePath: string): Promise<string> {
      const { data, error } = await files().createSignedUrl(storagePath, 60);
      check("Open file", error);
      return data!.signedUrl;
    },

    /** Saves a question with its answer, and returns the conversation. */
    async saveExchange(exchange: Exchange): Promise<string> {
      const { userId, question, answer, sources } = exchange;
      // Never show an answer from a document that was deleted or replaced
      // while the answer was being written.
      const versions = [...new Set(sources.map(({ versionId }) => versionId))];
      if (versions.length > 0) {
        const current = await db
          .from("document_versions")
          .select("id")
          .in("id", versions)
          .eq("user_id", userId)
          .eq("is_current", true);
        check("Check sources", current.error);
        if (current.data!.length < versions.length) throw changed();
      }

      let id = exchange.conversationId;
      if (!id) {
        const made = await db
          .from("conversations")
          .insert({ user_id: userId, title: question.slice(0, 80) })
          .select("id")
          .single<{ id: string }>();
        check("Start chat", made.error);
        id = made.data!.id;
      }
      const row = { conversation_id: id, user_id: userId };
      const asked = await db
        .from("messages")
        .insert({ ...row, role: "user", content: question });
      if (asked.error?.code === "23503")
        throw new HttpError(404, "That chat no longer exists.");
      check("Save question", asked.error);
      const answered = await db
        .from("messages")
        .insert({ ...row, role: "assistant", content: answer })
        .select("id")
        .single<{ id: string }>();
      check("Save answer", answered.error);
      if (sources.length > 0) {
        const cited = await db.from("message_sources").insert(
          sources.map((source) => ({
            message_id: answered.data!.id,
            user_id: userId,
            version_id: source.versionId,
            number: source.number,
            page: source.page,
            quote: source.quote,
          })),
        );
        if (cited.error) {
          // An answer must never stay without its sources.
          await db.from("messages").delete().eq("id", answered.data!.id);
          if (cited.error.code === "23503") throw changed();
          check("Save sources", cited.error);
        }
      }
      return id;
    },

    /** Renames one of the person's chats. False if they have no such chat. */
    async renameConversation(userId: string, id: string, title: string) {
      const { data, error } = await db
        .from("conversations")
        .update({ title })
        .eq("id", id)
        .eq("user_id", userId)
        .select("id");
      check("Rename chat", error);
      return (data ?? []).length > 0;
    },

    async deleteConversation(userId: string, id: string) {
      const { error } = await db
        .from("conversations")
        .delete()
        .eq("id", id)
        .eq("user_id", userId);
      check("Delete chat", error);
    },

    // ----------------------------------------- called by the background work

    async claim(): Promise<ClaimedVersion | null> {
      const { data, error } = await db.rpc("claim_version");
      check("Get next file", error);
      const row = (data as Record<string, unknown>[] | null)?.[0];
      if (!row) return null;
      const kind = (Object.keys(MIME_TYPES) as FileKind[]).find(
        (name) => MIME_TYPES[name] === row.mime_type,
      );
      return {
        id: row.id as string,
        userId: row.user_id as string,
        title: row.filename as string,
        kind: kind ?? "text",
        storagePath: row.storage_path as string,
        attempts: row.attempts as number,
      };
    },

    async download(version: ClaimedVersion): Promise<Buffer> {
      const { data, error } = await files().download(version.storagePath);
      check("Download file", error);
      return Buffer.from(await data!.arrayBuffer());
    },

    /** Also tells the database that this file is still being worked on. */
    async stillWanted(versionId: string): Promise<boolean> {
      const { data, error } = await db
        .from("document_versions")
        .update({ claimed_at: new Date().toISOString() })
        .eq("id", versionId)
        .eq("is_current", true)
        .eq("status", "processing")
        .select("id");
      check("Check file", error);
      return (data ?? []).length > 0;
    },

    async clearChunks(versionId: string) {
      const { error } = await db
        .from("chunks")
        .delete()
        .eq("version_id", versionId);
      check("Clear text", error);
    },

    async saveChunks(version: ClaimedVersion, chunks: SavedChunk[]) {
      const { error } = await db.from("chunks").insert(
        chunks.map((chunk) => ({
          user_id: version.userId,
          version_id: version.id,
          chunk_index: chunk.index,
          page: chunk.page,
          content: chunk.content,
          embedding: JSON.stringify(chunk.embedding),
        })),
      );
      check("Save text", error);
    },

    async markReady(versionId: string, pages: number, notice: string | null) {
      const { data, error } = await db
        .from("document_versions")
        .update({ status: "ready", page_count: pages, error: notice })
        .eq("id", versionId)
        .eq("is_current", true)
        .eq("status", "processing")
        .select("id");
      check("Mark file ready", error);
      return (data ?? []).length > 0;
    },

    async markFailed(versionId: string, reason: string) {
      const { error } = await db
        .from("document_versions")
        .update({ status: "failed", error: reason })
        .eq("id", versionId)
        .eq("status", "processing");
      check("Mark file failed", error);
    },

    /** Puts an unfinished file back in the queue. */
    async release(versionId: string) {
      const { error } = await db
        .from("document_versions")
        .update({ status: "queued" })
        .eq("id", versionId)
        .eq("status", "processing");
      check("Release file", error);
    },

    /** Tidies up after uploads that were cut off, and deleted files. */
    async cleanUp() {
      const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
      const stale = await db
        .from("document_versions")
        .delete()
        .eq("status", "uploading")
        .lt("created_at", hourAgo);
      check("Clear cut-off uploads", stale.error);
      const empty = await db
        .from("documents")
        .select("id, document_versions(id)")
        .is("document_versions", null)
        .lt("created_at", hourAgo)
        .limit(100);
      check("Find empty documents", empty.error);
      const ids = (empty.data ?? []).map((row) => row.id as string);
      if (ids.length > 0) {
        const { error } = await db.from("documents").delete().in("id", ids);
        check("Clear empty documents", error);
      }
      await removeFiles();
    },
  };
}

export type Store = NonNullable<ReturnType<typeof createStore>>;
type ForPeople =
  | "upload"
  | "deleteDocument"
  | "fileLink"
  | "readFile"
  | "saveExchange"
  | "renameConversation"
  | "deleteConversation";
export type PeopleStore = Pick<Store, ForPeople>;
export type WorkerStore = Omit<Store, ForPeople>;
