import { Router } from "express";
import { z } from "zod";
import type { AuthLocals } from "../auth.js";
import type { PeopleStore } from "../documents/store.js";
import { HttpError } from "../errors.js";
import type { Backend, DocumentSummary } from "../supabase.js";
import { answer, standAlone } from "./answer.js";
import type { Ask } from "./groq.js";

export type ChatTools = {
  ask: Ask;
  embed(texts: string[]): Promise<number[][]>;
};

const PASSAGES = 7;
const PER_MINUTE = 6;

const renameBody = z.object({ title: z.string().trim().min(1).max(80) });

const askBody = z.object({
  question: z.string().trim().min(1).max(1000),
  conversationId: z.uuid().nullish(),
});

/** Keeps one person from using up the shared limit. */
function rateLimit() {
  const recent = new Map<string, number[]>();
  return (userId: string) => {
    const now = Date.now();
    if (recent.size > 1000)
      for (const [id, times] of recent)
        if (times.every((time) => now - time > 60_000)) recent.delete(id);
    const times = (recent.get(userId) ?? []).filter((t) => now - t < 60_000);
    if (times.length >= PER_MINUTE)
      throw new HttpError(429, "That’s a lot of questions. Wait a minute.");
    recent.set(userId, [...times, now]);
  };
}

/** Says which documents could not be searched, so a gap isn't a surprise. */
function unread(documents: DocumentSummary[]): string {
  const waiting = documents.filter(
    ({ version }) =>
      version?.status !== "ready" && version?.status !== "failed",
  ).length;
  const failed = documents.filter(
    ({ version }) => version?.status === "failed",
  ).length;
  const say = (n: number, one: string, many: string) =>
    n === 0
      ? []
      : n === 1
        ? [`One document ${one}`]
        : [`${n} documents ${many}`];
  return [
    ...say(
      waiting,
      "is still being read, so I didn’t search it.",
      "are still being read, so I didn’t search them.",
    ),
    ...say(
      failed,
      "couldn’t be read, so I didn’t search it.",
      "couldn’t be read, so I didn’t search them.",
    ),
  ].join(" ");
}

/** Everything here is behind requireUser. */
export function chatRoutes(
  backend: Backend,
  store: PeopleStore | null,
  tools: ChatTools,
) {
  const router = Router();
  const limit = rateLimit();

  router.get("/", async (_req, res) => {
    const { token } = res.locals as AuthLocals;
    res.json({ conversations: await backend.listConversations(token) });
  });

  router.get("/:id", async (req, res) => {
    const { token } = res.locals as AuthLocals;
    const id = z.uuid().safeParse(req.params.id);
    const messages = id.success
      ? await backend.getMessages(token, id.data)
      : null;
    if (!messages) throw new HttpError(404, "That chat no longer exists.");
    res.json({ messages });
  });

  router.patch("/:id", async (req, res) => {
    const { user } = res.locals as AuthLocals;
    const id = z.uuid().safeParse(req.params.id);
    const body = renameBody.safeParse(req.body);
    if (!body.success)
      throw new HttpError(400, "A chat name needs 1 to 80 characters.");
    const renamed =
      id.success && store
        ? await store.renameConversation(user.id, id.data, body.data.title)
        : false;
    if (!renamed) throw new HttpError(404, "That chat no longer exists.");
    res.json({ id: id.data, title: body.data.title });
  });

  router.delete("/:id", async (req, res) => {
    const { user } = res.locals as AuthLocals;
    const id = z.uuid().safeParse(req.params.id);
    if (!id.success || !store)
      throw new HttpError(404, "That chat no longer exists.");
    await store.deleteConversation(user.id, id.data);
    res.status(204).end();
  });

  router.post("/", async (req, res) => {
    const { user, token } = res.locals as AuthLocals;
    const body = askBody.safeParse(req.body);
    if (!body.success)
      throw new HttpError(400, "Ask a question of up to 1,000 characters.");
    if (!store)
      throw new HttpError(503, "The server isn't connected to Supabase yet.");
    limit(user.id);
    const { question, conversationId } = body.data;

    let earlier: string[] = [];
    if (conversationId) {
      const messages = await backend.getMessages(token, conversationId);
      if (!messages) throw new HttpError(404, "That chat no longer exists.");
      earlier = messages
        .filter(({ role }) => role === "user")
        .slice(-3)
        .map(({ content }) => content);
    }

    const documents = await backend.listDocuments(token);
    if (documents.length === 0)
      throw new HttpError(409, "Upload a document first, then ask about it.");

    const ready = documents.some(({ version }) => version?.status === "ready");
    let reply: Awaited<ReturnType<typeof answer>> = {
      content: "",
      sources: [],
    };
    if (ready) {
      const search = await standAlone(tools.ask, question, earlier);
      const [vector] = await tools.embed([search]);
      const passages = await backend.search(token, search, vector!, PASSAGES);
      reply = await answer(tools.ask, search, passages);
    }
    const content = [reply.content, unread(documents)]
      .filter(Boolean)
      .join("\n\n");

    const id = await store.saveExchange({
      userId: user.id,
      conversationId: conversationId ?? null,
      question,
      answer: content,
      sources: reply.sources,
    });
    const messages = await backend.getMessages(token, id);
    res.json({ conversationId: id, messages: messages ?? [] });
  });

  return router;
}
