import cors from "cors";
import express, { type ErrorRequestHandler } from "express";
import helmet from "helmet";
import { requireUser, type AuthLocals } from "./auth.js";
import { missingKeys, type Config } from "./config.js";
import { HttpError } from "./errors.js";
import { createBackend, type Backend } from "./supabase.js";

export function createApp(
  config: Config,
  backend: Backend = createBackend(config),
) {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: config.WEB_ORIGIN }));
  app.use(express.json({ limit: "100kb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", configured: missingKeys(config).length === 0 });
  });

  // Everything below needs a signed-in user.
  app.use("/api", requireUser(backend), (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  app.get("/api/documents", async (_req, res) => {
    const { token } = res.locals as AuthLocals;
    res.json({ documents: await backend.listDocuments(token) });
  });

  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  // Users get a plain message. Request bodies are never logged, because they
  // can contain private document text.
  const onError: ErrorRequestHandler = (err, _req, res, next) => {
    if (res.headersSent) return next(err);
    if (err instanceof HttpError) {
      return void res.status(err.status).json({ error: err.message });
    }
    const status = Number(err?.status) || 500;
    if (status >= 500) console.error("Unhandled error:", err?.name ?? "Error");
    res
      .status(status)
      .json({ error: status < 500 ? "Bad request" : "Something went wrong" });
  };
  app.use(onError);

  return app;
}
