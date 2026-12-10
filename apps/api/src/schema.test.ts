// Runs supabase/schema.sql in a real in-memory Postgres and checks the
// promises made to users: private, latest version only, deleted means gone.
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { beforeAll, beforeEach, afterEach, describe, expect, it } from "vitest";

const schema = fs.readFileSync(
  new URL("../../../supabase/schema.sql", import.meta.url),
  "utf8",
);
// The parts of Supabase that the schema relies on.
const supabaseStub = `
  create role anon; create role authenticated;
  create role service_role bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  create schema extensions; grant usage on schema extensions to public;
  create schema auth; grant usage on schema auth to public;
  create schema storage;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create table storage.buckets (
    id text primary key, name text, public boolean, file_size_limit bigint);
  -- Supabase grants everything by default; the schema must take it back.
  alter default privileges in schema public
    grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public
    grant execute on functions to anon, authenticated, service_role;
`;

const ANNA = "00000000-0000-4000-8000-00000000000a";
const BEN = "00000000-0000-4000-8000-00000000000b";
const TABLES = [
  "documents",
  "document_versions",
  "chunks",
  "conversations",
  "messages",
  "message_sources",
];
const VECTOR = `[1${",0".repeat(383)}]`;

let db: PGlite;

async function as(role: string, uid: string) {
  await db.exec(`reset role; set test.uid = '${uid}'; set role ${role};`);
}

type Version = { id: string; document_id: string; storage_path: string };

/** Uploads a file the way the backend does, and returns its version. */
async function upload(
  userId: string,
  text: string,
  documentId: string | null = null,
) {
  await as("service_role", "");
  const { rows } = await db.query<Version>(
    "select * from begin_upload($1, $2, 'Doc', 'doc.pdf', 'application/pdf', 10)",
    [userId, documentId],
  );
  const version = rows[0]!;
  await db.query("select finish_upload($1, $2)", [userId, version.id]);
  await db.query("select claim_version()");
  await addChunk(userId, version.id, text);
  await db.query(
    "update document_versions set status = 'ready' where id = $1",
    [version.id],
  );
  return version;
}

const addChunk = (
  userId: string,
  versionId: string,
  text: string,
  index = 0,
) =>
  db.query(
    `insert into chunks (user_id, version_id, chunk_index, page, content, embedding)
     values ($1, $2, $5, 1, $3, $4)`,
    [userId, versionId, text, VECTOR, index],
  );

async function search(userId: string, question: string) {
  await as("authenticated", userId);
  const { rows } = await db.query<{ content: string; keyword_match: boolean }>(
    "select * from search_chunks($1, $2)",
    [question, VECTOR],
  );
  return rows;
}

/** Saves an answer that quotes the version, and returns the message id. */
async function answerQuoting(userId: string, versionId: string) {
  await as("service_role", "");
  const { rows } = await db.query<{ id: string }>(
    `with chat as (insert into conversations (user_id) values ($1) returning id),
     msg as (insert into messages (conversation_id, user_id, role, content)
       select id, $1, 'assistant', 'secret answer' from chat returning id)
     insert into message_sources (message_id, user_id, version_id, number, page, quote)
       select id, $1, $2, 1, 1, 'secret quote' from msg returning message_id as id`,
    [userId, versionId],
  );
  return rows[0]!.id;
}

async function count(table: string) {
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from ${table}`,
  );
  return rows[0]!.n;
}

beforeAll(async () => {
  db = await PGlite.create({ extensions: { vector } });
  await db.exec(supabaseStub);
  await db.exec(schema);
  await db.exec(schema); // running it twice must be safe
  await db.query("insert into auth.users values ($1), ($2)", [ANNA, BEN]);
}, 60_000);

// Every test is undone afterwards.
beforeEach(async () => void (await db.exec("begin")));
afterEach(async () => void (await db.exec("rollback")));

describe("private", () => {
  it.each(TABLES)("never shows %s rows to another user", async (table) => {
    const version = await upload(ANNA, "salary 900");
    await answerQuoting(ANNA, version.id);
    await as("authenticated", ANNA);
    expect(await count(table)).toBeGreaterThan(0);
    await as("authenticated", BEN);
    expect(await count(table)).toBe(0);
  });

  it.each([...TABLES, "file_deletions"])(
    "shows no %s to someone signed out",
    async (table) => {
      await as("anon", "");
      await expect(count(table)).rejects.toThrow(/permission denied/);
    },
  );

  it.each([...TABLES, "file_deletions"])(
    "lets no browser write to %s",
    async (table) => {
      await as("authenticated", ANNA);
      await expect(db.query(`delete from ${table}`)).rejects.toThrow(
        /permission denied/,
      );
    },
  );

  it("search never returns another user's text", async () => {
    await upload(ANNA, "salary 900");
    expect(await search(ANNA, "salary")).toHaveLength(1);
    expect(await search(BEN, "salary")).toHaveLength(0);
  });

  it.each(["authenticated", "anon"])(
    "keeps backend functions away from %s",
    async (role) => {
      await as(role, ANNA);
      await expect(
        db.query("select finish_upload($1, $1)", [BEN]),
      ).rejects.toThrow(/permission denied/);
    },
  );

  it("refuses to add a version to another user's document", async () => {
    const version = await upload(ANNA, "x");
    await expect(upload(BEN, "y", version.document_id)).rejects.toThrow(
      /document not found/,
    );
  });

  it("refuses to attach text to another user's file", async () => {
    const version = await upload(ANNA, "x");
    await expect(addChunk(BEN, version.id, "y", 1)).rejects.toThrow(
      /foreign key/,
    );
  });
});

describe("latest version only", () => {
  it("answers from the new version", async () => {
    const v1 = await upload(ANNA, "rent is 100");
    await upload(ANNA, "rent is 200", v1.document_id);
    const found = await search(ANNA, "rent");
    expect(found.map((row) => row.content)).toEqual(["rent is 200"]);
  });

  it("hides the old version while the new one is still being read", async () => {
    const v1 = await upload(ANNA, "rent is 100");
    await as("service_role", "");
    const { rows } = await db.query<Version>(
      "select * from begin_upload($1, $2, '', 'doc.pdf', 'application/pdf', 10)",
      [ANNA, v1.document_id],
    );
    // The new file hasn't arrived yet, so the old one still counts.
    expect(await search(ANNA, "rent")).toHaveLength(1);
    await as("service_role", "");
    await db.query("select finish_upload($1, $2)", [ANNA, rows[0]!.id]);
    expect(await search(ANNA, "rent")).toHaveLength(0);
    await as("service_role", "");
    expect(await count("chunks")).toBe(0);
  });

  it("keeps the highest version when two uploads finish out of order", async () => {
    const v1 = await upload(ANNA, "one");
    await as("service_role", "");
    const begin = async () =>
      (
        await db.query<Version>(
          "select * from begin_upload($1, $2, '', 'doc.pdf', 'application/pdf', 10)",
          [ANNA, v1.document_id],
        )
      ).rows[0]!.id;
    const second = await begin();
    const third = await begin();
    await db.query("select finish_upload($1, $2)", [ANNA, third]);
    await db.query("select finish_upload($1, $2)", [ANNA, second]);
    const { rows } = await db.query<{ id: string }>(
      "select id from document_versions where is_current",
    );
    expect(rows).toEqual([{ id: third }]);
  });
});

describe("deleted means gone", () => {
  it("removes text, answers and quotes, and lists the file for removal", async () => {
    const version = await upload(ANNA, "secret text");
    await answerQuoting(ANNA, version.id);
    await db.query("delete from documents where id = $1", [
      version.document_id,
    ]);
    for (const table of TABLES.filter((name) => name !== "conversations")) {
      expect(await count(table), table).toBe(0);
    }
    const { rows } = await db.query("select storage_path from file_deletions");
    expect(rows).toEqual([{ storage_path: version.storage_path }]);
    expect(version.storage_path.startsWith(`${ANNA}/`)).toBe(true);
  });

  it("keeps other documents' answers", async () => {
    const gone = await upload(ANNA, "a");
    const kept = await upload(ANNA, "b");
    await answerQuoting(ANNA, kept.id);
    await db.query("delete from documents where id = $1", [gone.document_id]);
    expect(await count("messages")).toBe(1);
  });

  it("removes everything when the account is deleted", async () => {
    const version = await upload(ANNA, "a");
    await answerQuoting(ANNA, version.id);
    await db.exec("reset role");
    await db.query("delete from auth.users where id = $1", [ANNA]);
    for (const table of TABLES) expect(await count(table), table).toBe(0);
    expect(await count("file_deletions")).toBe(1);
  });
});

describe("search", () => {
  it("finds exact words in a full question", async () => {
    await upload(ANNA, "Invoice INV-2041 total 900");
    const [row] = await search(ANNA, "What is the total on invoice 2041?");
    expect(row?.keyword_match).toBe(true);
  });

  it.each(["", "???", "the of", "a & b | !c:* 'quote"])(
    "copes with the question %j",
    async (question) => {
      await upload(ANNA, "text");
      await expect(search(ANNA, question)).resolves.toHaveLength(1);
    },
  );
});

describe("background jobs", () => {
  it("hands out each file once, and gives up after three crashes", async () => {
    await as("service_role", "");
    const { rows } = await db.query<Version>(
      "select * from begin_upload($1, null, 'Doc', 'd.pdf', 'application/pdf', 10)",
      [ANNA],
    );
    const id = rows[0]!.id;
    const claim = async () =>
      (await db.query("select * from claim_version()")).rows.length;
    expect(await claim()).toBe(0); // not uploaded yet
    await db.query("select finish_upload($1, $2)", [ANNA, id]);
    for (let attempt = 0; attempt < 3; attempt++) {
      expect(await claim()).toBe(1);
      expect(await claim()).toBe(0);
      await db.query(
        "update document_versions set claimed_at = now() - interval '1 hour'",
      );
    }
    expect(await claim()).toBe(0);
    const result = await db.query("select status from document_versions");
    expect(result.rows).toEqual([{ status: "failed" }]);
  });
});
