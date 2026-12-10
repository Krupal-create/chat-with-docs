"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useState, type FormEvent } from "react";

const FIELD =
  "mt-1.5 block h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base focus:border-blue-800 focus:outline-2 focus:outline-blue-800";

export function AuthForm({ supabase }: { supabase: SupabaseClient }) {
  const [mode, setMode] = useState<"sign-up" | "sign-in">("sign-up");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const isNew = mode === "sign-up";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const credentials = {
      email: String(form.get("email")).trim(),
      password: String(form.get("password")),
    };
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = isNew
        ? await supabase.auth.signUp(credentials)
        : await supabase.auth.signInWithPassword(credentials);
      if (error) setMessage(error.message);
      else if (!data.session) {
        setMessage("Check your email and open the link to finish signing up.");
      }
    } catch {
      setMessage("Can't reach the login service. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh md:grid-cols-[1.1fr_1fr]">
      <section className="flex flex-col justify-center gap-10 bg-blue-950 px-6 py-12 text-white md:px-14">
        <h1 className="max-w-lg text-4xl leading-tight font-semibold tracking-tight md:text-5xl">
          Ask your documents. Check every answer.
        </h1>
        <figure className="max-w-md rounded-xl bg-white p-5 text-slate-900">
          <figcaption className="text-sm text-slate-500">Example</figcaption>
          <p className="mt-2 font-medium">
            How much notice do I need to give to end the lease?
          </p>
          <p className="mt-3">
            You need to give{" "}
            <mark className="rounded bg-amber-200 px-1">60 days</mark> written
            notice.
          </p>
          <p className="mt-3 border-t border-slate-200 pt-3 text-sm text-slate-600">
            Lease agreement.pdf, page 7
          </p>
        </figure>
      </section>

      <section className="flex items-center justify-center px-6 py-12">
        <form onSubmit={submit} className="w-full max-w-sm">
          <h2 className="text-2xl font-semibold tracking-tight">
            {isNew ? "Create your account" : "Welcome back"}
          </h2>
          <p className="mt-2 text-slate-600">
            Other people can’t see your documents.
          </p>

          <label className="mt-8 block text-sm font-medium">
            Email
            <input
              className={FIELD}
              name="email"
              type="email"
              autoComplete="email"
              required
            />
          </label>
          <label className="mt-5 block text-sm font-medium">
            Password
            <input
              className={FIELD}
              name="password"
              type="password"
              autoComplete={isNew ? "new-password" : "current-password"}
              minLength={isNew ? 8 : undefined}
              aria-describedby={isNew ? "password-help" : undefined}
              required
            />
          </label>
          {isNew && (
            <p id="password-help" className="mt-1.5 text-sm text-slate-500">
              At least 8 characters
            </p>
          )}

          <p role="alert" className="mt-4 text-sm text-red-700 empty:hidden">
            {message}
          </p>

          <button
            disabled={busy}
            className="mt-6 h-11 w-full cursor-pointer rounded-lg bg-blue-900 font-medium text-white hover:bg-blue-800 disabled:cursor-wait disabled:opacity-60"
          >
            {busy ? "Please wait…" : isNew ? "Create account" : "Sign in"}
          </button>
          <p className="mt-5 text-sm text-slate-600">
            {isNew ? "Already have an account?" : "New here?"}{" "}
            <button
              type="button"
              className="min-h-11 cursor-pointer font-medium text-blue-900 underline underline-offset-4"
              onClick={() => {
                setMode(isNew ? "sign-in" : "sign-up");
                setMessage("");
              }}
            >
              {isNew ? "Sign in" : "Create account"}
            </button>
          </p>
        </form>
      </section>
    </main>
  );
}
