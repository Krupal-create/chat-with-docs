import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { loadConfig } from "../config.js";
import { fakeBackend, fakeStore, ID } from "../testing.js";

const store = fakeStore();
const onUpload = vi.fn();
const app = createApp(
  loadConfig({}),
  fakeBackend({
    findFile: async (token) => (token === "anna" ? "anna-id/d/v" : null),
  }),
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

describe("opening a file", () => {
  const open = (token: string) =>
    request(app)
      .get(`/api/documents/${ID}/file`)
      .set("Authorization", `Bearer ${token}`);

  it("gives its owner a link", async () => {
    expect((await open("anna")).body).toEqual({ url: "https://file.example" });
    expect(store.fileLink).toHaveBeenCalledWith("anna-id/d/v");
  });

  it("sends its owner the file", async () => {
    const res = await request(app)
      .get(`/api/documents/${ID}/content`)
      .set("Authorization", "Bearer anna")
      .buffer(true)
      .parse((r, done) => {
        const parts: Buffer[] = [];
        r.on("data", (part: Buffer) => parts.push(part));
        r.on("end", () => done(null, Buffer.concat(parts)));
      });
    expect(res.status).toBe(200);
    expect(String(res.body)).toBe("%PDF");
    expect(store.readFile).toHaveBeenCalledWith("anna-id/d/v");
  });

  it("sends nobody else the file", async () => {
    const res = await request(app)
      .get(`/api/documents/${ID}/content`)
      .set("Authorization", "Bearer ben");
    expect(res.status).toBe(404);
    expect(store.readFile).not.toHaveBeenCalled();
  });

  it("gives nobody else one", async () => {
    expect((await open("ben")).status).toBe(404);
    expect(store.fileLink).not.toHaveBeenCalled();
  });
});
