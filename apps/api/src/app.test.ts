import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";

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

describe("config", () => {
  it("refuses to start in production without keys", () => {
    expect(() => loadConfig({ NODE_ENV: "production" })).toThrow(
      /SUPABASE_URL/,
    );
  });

  it("treats an empty value as not set", () => {
    expect(loadConfig({ GROQ_API_KEY: "" }).GROQ_API_KEY).toBeUndefined();
  });
});
