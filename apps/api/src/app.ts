import cors from "cors";
import express, { type ErrorRequestHandler } from "express";
import helmet from "helmet";
import { missingKeys, type Config } from "./config.js";

export function createApp(config: Config) {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: config.WEB_ORIGIN }));
  app.use(express.json({ limit: "100kb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", configured: missingKeys(config).length === 0 });
  });

  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  // Users get a plain message. Request bodies are never logged, because they
  // can contain private document text.
  const onError: ErrorRequestHandler = (err, _req, res, next) => {
    if (res.headersSent) return next(err);
    const status = Number(err?.status) || 500;
    if (status >= 500) console.error("Unhandled error:", err?.name ?? "Error");
    res
      .status(status)
      .json({ error: status < 500 ? "Bad request" : "Something went wrong" });
  };
  app.use(onError);

  return app;
}
