import cors from "cors";
import express, { type ErrorRequestHandler } from "express";
import helmet from "helmet";
import { requireUser } from "./auth.js";
import { createAsk } from "./chat/groq.js";
import { chatRoutes, type ChatTools } from "./chat/routes.js";
import { missingKeys, type Config } from "./config.js";
import { embed } from "./documents/embed.js";
import { documentRoutes, MAX_MEGABYTES } from "./documents/routes.js";
import { createStore, type PeopleStore } from "./documents/store.js";
import { HttpError } from "./errors.js";
import { createBackend, type Backend } from "./supabase.js";

export function createApp(
  config: Config,
  backend: Backend = createBackend(config),
  store: PeopleStore | null = createStore(config),
  onUpload: () => void = () => {},
  chatTools: ChatTools = { ask: createAsk(config), embed },
) {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: config.WEB_ORIGIN, maxAge: 3600 }));
  app.use(express.json({ limit: "100kb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", configured: missingKeys(config).length === 0 });
  });

  // Everything below needs a signed-in user.
  app.use("/api", requireUser(backend), (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  app.use("/api/documents", documentRoutes(backend, store, onUpload));
  app.use("/api/chats", chatRoutes(backend, store, chatTools));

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
    if (err?.type === "entity.too.large") {
      return void res.status(413).json({
        error: `That file is too big. The limit is ${MAX_MEGABYTES} MB.`,
      });
    }
    const status = Number(err?.status) || 500;
    if (status >= 500)
      console.error(`${err?.name ?? "Error"}: ${err?.message ?? "unknown"}`);
    res
      .status(status)
      .json({ error: status < 500 ? "Bad request" : "Something went wrong" });
  };
  app.use(onError);

  return app;
}
