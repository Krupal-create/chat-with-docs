import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { loadConfig } from "../config.js";
import type { DocumentSummary, Message } from "../supabase.js";
import { fakeBackend, fakeStore, ID } from "../testing.js";
import type { Ask } from "./groq.js";

const OTHER = "00000000-0000-4000-8000-000000000002";
const doc = (status: string) =>
  ({
    id: status,
    title: "",
    createdAt: "",
    version: { status },
  }) as DocumentSummary;

function setUp(documents = [doc("ready")]) {
  const store = fakeStore();
  const search = vi.fn(async () => []);
  const ask = vi.fn(async () => ({ question: "What is the rent in March?" }));
  const backend = fakeBackend({
    listDocuments: async () => documents,
    search,
    getMessages: async (token, id) =>
      token === "anna" && id === ID
        ? ([
            {
              id: "m",
              role: "user",
              content: "What is the rent?",
              sources: [],
            },
            {
              id: "n",
              role: "assistant",
              content: "Old answer 111",
              sources: [],
            },
          ] satisfies Message[])
        : null,
  });
  const app = createApp(loadConfig({}), backend, store, () => {}, {
    ask: ask as unknown as Ask,
    embed: async (texts) => texts.map(() => [1]),
  });
  const post = (body: object, token = "anna") =>
    request(app)
      .post("/api/chats")
      .set("Authorization", `Bearer ${token}`)
      .send(body);
  return { app, store, search, ask, post };
}

let t: ReturnType<typeof setUp>;
beforeEach(() => void (t = setUp()));

describe("chat", () => {
  it("searches and saves as the signed-in person", async () => {
    const res = await t.post({ question: " Rent? ", userId: "ben-id" });
    expect(res.status).toBe(200);
    expect(t.search).toHaveBeenCalledWith(
      "anna",
      "Rent?",
      [1],
      expect.any(Number),
    );
    expect(t.store.saveExchange).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "anna-id", question: "Rent?" }),
    );
  });

  it("uses earlier questions, but never earlier answers", async () => {
    await t.post({ question: "And in March?", conversationId: ID });
    const sent = JSON.stringify(t.ask.mock.calls);
    expect(sent).toContain("What is the rent?");
    expect(sent).not.toContain("Old answer 111");
    expect(t.search).toHaveBeenCalledWith(
      "anna",
      "What is the rent in March?",
      [1],
      expect.any(Number),
    );
  });

  it("keeps people out of each other's chats", async () => {
    const res = await t.post({ question: "Hi", conversationId: ID }, "ben");
    expect(res.status).toBe(404);
    expect(t.store.saveExchange).not.toHaveBeenCalled();
    const read = await request(t.app)
      .get(`/api/chats/${ID}`)
      .set("Authorization", "Bearer ben");
    expect(read.status).toBe(404);
  });

  it.each([
    {},
    { question: "" },
    { question: "x".repeat(1001) },
    { question: "a", conversationId: "x" },
  ])("refuses a bad question", async (body) => {
    expect((await t.post(body)).status).toBe(400);
  });

  it("refuses someone who isn't signed in", async () => {
    expect((await t.post({ question: "Hi" }, "nobody")).status).toBe(401);
  });

  it("asks for a document first", async () => {
    expect((await setUp([]).post({ question: "Hi" })).status).toBe(409);
  });

  it("says which documents it could not search", async () => {
    const { post, store } = setUp([
      doc("ready"),
      doc("processing"),
      doc("failed"),
    ]);
    await post({ question: "Hi" });
    const { answer } = store.saveExchange.mock.calls[0]![0];
    expect(answer).toMatch(/couldn’t find/);
    expect(answer).toMatch(/One document is still being read/);
    expect(answer).toMatch(/One document couldn’t be read/);
  });

  it("limits how fast one person can ask, but not others", async () => {
    for (let i = 0; i < 6; i++) await t.post({ question: "Hi" });
    expect((await t.post({ question: "Hi" })).status).toBe(429);
    expect((await t.post({ question: "Hi" }, "ben")).status).toBe(200);
  });

  it("deletes a chat as the signed-in person", async () => {
    await request(t.app)
      .delete(`/api/chats/${OTHER}`)
      .set("Authorization", "Bearer ben");
    expect(t.store.deleteConversation).toHaveBeenCalledWith("ben-id", OTHER);
  });

  it("renames a chat as the signed-in person", async () => {
    const res = await request(t.app)
      .patch(`/api/chats/${OTHER}`)
      .set("Authorization", "Bearer ben")
      .send({ title: "  Rent questions  " });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: OTHER, title: "Rent questions" });
    expect(t.store.renameConversation).toHaveBeenCalledWith(
      "ben-id",
      OTHER,
      "Rent questions",
    );
  });

  it("refuses an empty chat name", async () => {
    const res = await request(t.app)
      .patch(`/api/chats/${OTHER}`)
      .set("Authorization", "Bearer ben")
      .send({ title: "   " });
    expect(res.status).toBe(400);
    expect(t.store.renameConversation).not.toHaveBeenCalled();
  });

  it("can't rename someone else's chat", async () => {
    t.store.renameConversation.mockResolvedValueOnce(false);
    const res = await request(t.app)
      .patch(`/api/chats/${OTHER}`)
      .set("Authorization", "Bearer ben")
      .send({ title: "Mine now" });
    expect(res.status).toBe(404);
  });
});
