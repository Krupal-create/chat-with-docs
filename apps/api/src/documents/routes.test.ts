import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { loadConfig } from "../config.js";
import type { Upload } from "./store.js";

const ID = "00000000-0000-4000-8000-000000000001";
const store = {
  upload: vi.fn(async (_upload: Upload) => ID),
  deleteDocument: vi.fn(async (_user: string, _id: string) => {}),
};
const onUpload = vi.fn();
const app = createApp(
  loadConfig({}),
  {
    getUser: async (token) =>
      token === "anna" ? { id: "anna-id", email: "" } : null,
    listDocuments: async () => [],
  },
  store,
  onUpload,
);
const post = (query: object, body: string | Buffer, token = "anna") =>
  request(app)
    .post("/api/documents")
    .query(query)
    .set("Authorization", `Bearer ${token}`)
    .set("Content-Type", "application/octet-stream")
    .send(body);

beforeEach(() => vi.clearAllMocks());

describe("uploading", () => {
  it("saves the file for the signed-in person only", async () => {
    const res = await post(
      { filename: "../Lease é.pdf", userId: "ben-id" },
      "%PDF-1.7 hello",
    );
    expect(res.status).toBe(201);
    expect(store.upload).toHaveBeenCalledWith({
      userId: "anna-id",
      replaces: null,
      filename: "Lease é.pdf",
      kind: "pdf",
      data: Buffer.from("%PDF-1.7 hello"),
    });
    expect(onUpload).toHaveBeenCalled();
  });

  it("passes on which document is being replaced", async () => {
    await post({ filename: "a.txt", replaces: ID }, "hello");
    expect(store.upload.mock.calls[0]![0].replaces).toBe(ID);
  });

  it.each([
    ["an unknown type", { filename: "a.exe" }, "MZ", 415],
    ["an empty file", { filename: "a.txt" }, "", 400],
    ["no name", {}, "hello", 400],
    ["a bad id", { filename: "a.txt", replaces: "x" }, "hello", 400],
    ["a huge file", { filename: "a.txt" }, Buffer.alloc(27e6, "a"), 413],
  ])("refuses %s", async (_name, query, body, status) => {
    const res = await post(query, body);
    expect(res.status).toBe(status);
    expect(res.body.error).toBeTruthy();
    expect(store.upload).not.toHaveBeenCalled();
  });

  it("refuses someone who isn't signed in", async () => {
    const res = await post({ filename: "a.txt" }, "hello", "nobody");
    expect(res.status).toBe(401);
    expect(store.upload).not.toHaveBeenCalled();
  });
});

describe("deleting", () => {
  const remove = (id: string) =>
    request(app)
      .delete(`/api/documents/${id}`)
      .set("Authorization", "Bearer anna");

  it("deletes as the signed-in person", async () => {
    expect((await remove(ID)).status).toBe(204);
    expect(store.deleteDocument).toHaveBeenCalledWith("anna-id", ID);
  });

  it("refuses a bad id", async () => {
    expect((await remove("x")).status).toBe(404);
    expect(store.deleteDocument).not.toHaveBeenCalled();
  });
});
