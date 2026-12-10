import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { fakeBackend } from "./testing.js";

const app = createApp(loadConfig({}));

describe("api", () => {
  it("reports health, and that keys are not set", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok", configured: false });
  });

  it("only allows the web app's origin", async () => {
    const res = await request(app)
      .get("/api/health")
      .set("Origin", "https://evil.example");
    expect(res.headers["access-control-allow-origin"]).toBe(
      "http://localhost:3000",
    );
  });

  it("returns 404 for unknown routes", async () => {
    const res = await request(app).get("/nope");
    expect(res.status).toBe(404);
  });

  it("returns 400 for broken JSON without leaking details", async () => {
    const res = await request(app)
      .post("/api/health")
      .set("Content-Type", "application/json")
      .send("{private text");
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Bad request" });
  });
});

describe("login", () => {
  const backend = fakeBackend({
    getUser: async (token) =>
      token === "good" ? { id: "u1", email: "a@example.com" } : null,
    // Returns the token, to prove whose token the query ran with.
    listDocuments: async (token) => [
      { id: "d1", title: token, createdAt: "", version: null },
    ],
  });
  const withLogin = createApp(loadConfig({}), backend);
  const get = (auth?: string) => {
    const req = request(withLogin).get("/api/documents");
    return auth ? req.set("Authorization", auth) : req;
  };

  it.each([undefined, "Bearer bad", "good", "Basic good", "Bearer "])(
    "refuses %s",
    async (auth) => {
      const res = await get(auth);
      expect(res.status).toBe(401);
      expect(res.body.documents).toBeUndefined();
    },
  );

  it("runs queries with the signed-in user's own token", async () => {
    const res = await get("Bearer good");
    expect(res.status).toBe(200);
    expect(res.body.documents[0].title).toBe("good");
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it("explains when Supabase is not connected", async () => {
    const res = await request(app)
      .get("/api/documents")
      .set("Authorization", "Bearer x");
    expect(res.status).toBe(503);
  });
});

describe("config", () => {
  it("refuses to start in production without keys", () => {
    expect(() => loadConfig({ NODE_ENV: "production" })).toThrow(
      /SUPABASE_URL/,
    );
  });

  it("copes with a slash at the end of the web address", () => {
    expect(loadConfig({ WEB_ORIGIN: "https://a.example/" }).WEB_ORIGIN).toBe(
      "https://a.example",
    );
  });

  it("treats an empty value as not set", () => {
    expect(loadConfig({ GROQ_API_KEY: "" }).GROQ_API_KEY).toBeUndefined();
  });
});
