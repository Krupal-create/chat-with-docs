import type { RequestHandler } from "express";
import { HttpError } from "./errors.js";
import type { Backend, User } from "./supabase.js";

/** Filled in by requireUser, so every route behind it can rely on these. */
export type AuthLocals = { user: User; token: string };

export function requireUser(backend: Backend): RequestHandler {
  return async (req, res, next) => {
    const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
    const user = token ? await backend.getUser(token) : null;
    if (!user) throw new HttpError(401, "Please sign in.");
    Object.assign(res.locals, { user, token });
    next();
  };
}
