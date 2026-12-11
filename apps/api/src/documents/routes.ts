import express, { Router } from "express";
import { z } from "zod";
import type { AuthLocals } from "../auth.js";
import { HttpError } from "../errors.js";
import type { Backend } from "../supabase.js";
import { cleanFilename, findKind } from "./file-kind.js";
import type { PeopleStore } from "./store.js";

export const MAX_MEGABYTES = 25;

const uploadQuery = z.object({
  filename: z.string().min(1).max(500),
  replaces: z.uuid().optional(),
});
const idParam = z.uuid();

function need(store: PeopleStore | null): PeopleStore {
  if (!store)
    throw new HttpError(503, "The server isn't connected to Supabase yet.");
  return store;
}

/** Everything here is behind requireUser. */
export function documentRoutes(
  backend: Backend,
  store: PeopleStore | null,
  onUpload: () => void,
) {
  const router = Router();

  router.get("/", async (_req, res) => {
    const { token } = res.locals as AuthLocals;
    res.json({ documents: await backend.listDocuments(token) });
  });

  // The file is the request body; its name is in the address.
  router.post(
    "/",
    express.raw({ type: () => true, limit: `${MAX_MEGABYTES}mb` }),
    async (req, res) => {
      const { user } = res.locals as AuthLocals;
      const query = uploadQuery.safeParse(req.query);
      if (!query.success) throw new HttpError(400, "Bad request");
      const data: unknown = req.body;
      if (!Buffer.isBuffer(data) || data.length === 0)
        throw new HttpError(400, "That file is empty.");
      const filename = cleanFilename(query.data.filename);
      const kind = findKind(data, filename);
      if (!kind)
        throw new HttpError(
          415,
          "Upload a PDF, Word (.docx), text, Markdown or CSV file.",
        );
      const id = await need(store).upload({
        userId: user.id,
        replaces: query.data.replaces ?? null,
        filename,
        kind,
        data,
      });
      onUpload();
      res.status(201).json({ id });
    },
  );

  // A short-lived link to the file, so a source can be checked.
  router.get("/:id/file", async (req, res) => {
    const { token } = res.locals as AuthLocals;
    const id = idParam.safeParse(req.params.id);
    const path = id.success ? await backend.findFile(token, id.data) : null;
    if (!path) throw new HttpError(404, "That document no longer exists.");
    res.json({ url: await need(store).fileLink(path) });
  });

  // The file itself, so the app can show the quoted words highlighted.
  router.get("/:id/content", async (req, res) => {
    const { token } = res.locals as AuthLocals;
    const id = idParam.safeParse(req.params.id);
    const path = id.success ? await backend.findFile(token, id.data) : null;
    if (!path) throw new HttpError(404, "That document no longer exists.");
    const data = await need(store).readFile(path);
    res.set("Content-Type", "application/octet-stream").send(data);
  });

  router.delete("/:id", async (req, res) => {
    const { user } = res.locals as AuthLocals;
    const id = idParam.safeParse(req.params.id);
    if (!id.success)
      throw new HttpError(404, "That document no longer exists.");
    await need(store).deleteDocument(user.id, id.data);
    res.status(204).end();
  });

  return router;
}
