"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useRef, useState, type FormEvent } from "react";

const FIELD =
  "mt-2 block h-12 w-full rounded-lg border border-edge bg-night/70 px-4 text-base text-chalk focus:border-lamp focus:outline-2 focus:outline-lamp";
const BUTTON =
  "cursor-pointer rounded-lg bg-lamp font-semibold text-night hover:bg-lamp-bright focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lamp";
const TITLE = "font-display font-semibold tracking-[-0.03em] text-balance";

export function AuthForm({ supabase }: { supabase: SupabaseClient }) {
  const [mode, setMode] = useState<"sign-up" | "sign-in">("sign-up");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const isNew = mode === "sign-up";
  const canvas = useRef<HTMLCanvasElement>(null);
  const email = useRef<HTMLInputElement>(null);

  // The 3D scene is extra: if it can't load, the page still works.
  useEffect(() => {
    let stop: (() => void) | undefined;
    let left = false;
    import("@/lib/paper-scene")
      .then(({ startPaperScene }) => {
        if (!left && canvas.current) stop = startPaperScene(canvas.current);
      })
      .catch(() => {});
    return () => {
      left = true;
      stop?.();
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    // preventScroll: the form is still off screen, about to slide in.
    email.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function openForm(next: typeof mode) {
    setMode(next);
    setMessage("");
    setOpen(true);
  }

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
    <>
      <canvas
        ref={canvas}
        aria-hidden
        className="fixed inset-0 -z-10 size-full"
      />
      <div
        inert={open}
        className={`transition-opacity duration-500 motion-reduce:transition-none ${open ? "opacity-0" : ""}`}
      >
        <header className="fixed inset-x-0 top-0 z-10 flex items-center justify-between bg-linear-to-b from-night from-40% to-transparent px-5 pt-4 pb-8 sm:px-10 sm:pt-6 sm:pb-12">
          <p className="font-semibold">Chat with your documents</p>
          <button
            className="min-h-11 cursor-pointer rounded-lg px-3 font-semibold hover:text-lamp"
            onClick={() => openForm("sign-in")}
          >
            Sign in
          </button>
        </header>

        <main className="quiet flex min-h-svh flex-col items-center justify-center px-5 py-28 text-center">
          <h1
            className={`${TITLE} max-w-[12ch] text-6xl leading-[0.95] sm:text-8xl`}
          >
            You signed it. Now find it.
          </h1>
          <p className="mt-7 max-w-[36ch] text-lg text-chalk/85 sm:text-xl">
            Ask your documents a question. Get the answer, and the page it came
            from.
          </p>
          <button
            className={`${BUTTON} mt-9 h-13 px-7 text-lg`}
            onClick={() => openForm("sign-up")}
          >
            Create account
          </button>
        </main>
      </div>

      <div className="pointer-events-none fixed inset-0 z-20 overflow-clip">
        <div
          inert={!open}
          className={`absolute inset-y-0 right-0 flex w-full flex-col overflow-y-auto bg-night/90 px-5 transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none sm:max-w-2xl sm:bg-transparent sm:bg-linear-to-l sm:from-night sm:from-80% sm:to-transparent sm:pr-12 sm:pl-40 ${open ? "pointer-events-auto" : "translate-x-full"}`}
        >
          <button
            className="mt-4 min-h-11 cursor-pointer self-end rounded-lg px-3 font-semibold hover:text-lamp sm:mt-6"
            onClick={() => setOpen(false)}
          >
            Back
          </button>
          <form onSubmit={submit} className="m-auto w-full max-w-md py-10">
            <h2 className={`${TITLE} text-4xl leading-none sm:text-5xl`}>
              {isNew ? "Create your account" : "Welcome back"}
            </h2>
            <p className="mt-4 text-dusk">
              Your documents stay private to your account.
            </p>

            <label className="mt-8 block text-sm font-medium">
              Email
              <input
                className={FIELD}
                ref={email}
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
              <p id="password-help" className="mt-1.5 text-sm text-dusk">
                At least 8 characters
              </p>
            )}

            <p role="alert" className="mt-4 text-sm text-alarm empty:hidden">
              {message}
            </p>

            <button
              disabled={busy}
              className={`${BUTTON} mt-6 h-12 w-full disabled:cursor-wait disabled:opacity-60`}
            >
              {busy ? "Please wait…" : isNew ? "Create account" : "Sign in"}
            </button>
            <p className="mt-5 text-sm text-dusk">
              {isNew ? "Already have an account?" : "New here?"}{" "}
              <button
                type="button"
                className="min-h-11 cursor-pointer font-medium text-lamp underline underline-offset-4"
                onClick={() => {
                  setMode(isNew ? "sign-in" : "sign-up");
                  setMessage("");
                }}
              >
                {isNew ? "Sign in" : "Create account"}
              </button>
            </p>
          </form>
        </div>
      </div>
    </>
  );
}
