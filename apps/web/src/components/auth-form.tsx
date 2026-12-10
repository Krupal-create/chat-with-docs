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
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const isNew = mode === "sign-up";
  const canvas = useRef<HTMLCanvasElement>(null);
  const page = useRef<HTMLElement>(null);
  const email = useRef<HTMLInputElement>(null);

  // The 3D scene is extra: if it can't load, the page still works.
  useEffect(() => {
    let stop: (() => void) | undefined;
    let left = false;
    import("@/lib/paper-scene")
      .then(({ startPaperScene }) => {
        if (left || !canvas.current || !page.current) return;
        stop = startPaperScene(
          canvas.current,
          Array.from(page.current.querySelectorAll("section")),
        );
      })
      .catch(() => {});
    return () => {
      left = true;
      stop?.();
    };
  }, []);

  function goToForm(next: typeof mode) {
    setMode(next);
    setMessage("");
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    email.current?.focus({ preventScroll: true });
    email.current?.closest("section")?.scrollIntoView({
      behavior: still ? "auto" : "smooth",
    });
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
      <header className="fixed inset-x-0 top-0 z-10 flex items-center justify-between bg-linear-to-b from-night from-40% to-transparent px-5 pt-4 pb-8 sm:px-10 sm:pt-6 sm:pb-12">
        <p className="font-semibold">Chat with your documents</p>
        <button
          className="min-h-11 cursor-pointer rounded-lg px-3 font-semibold hover:text-lamp"
          onClick={() => goToForm("sign-in")}
        >
          Sign in
        </button>
      </header>

      <main ref={page}>
        <section className="quiet flex min-h-[115svh] flex-col items-center justify-center px-5 text-center">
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
            onClick={() => goToForm("sign-up")}
          >
            Create account
          </button>
        </section>

        <section className="quiet flex min-h-[130svh] items-center justify-center px-5 text-center">
          <blockquote
            className={`${TITLE} max-w-[14ch] text-5xl leading-none sm:text-7xl`}
          >
            “Can I move out early without paying?”
          </blockquote>
        </section>

        <section className="mx-auto flex min-h-[130svh] max-w-7xl items-end px-5 pb-[18svh] sm:px-10 lg:items-center lg:pb-0">
          <div className="max-w-md max-lg:rounded-2xl max-lg:bg-night/90 max-lg:p-6">
            <h2 className={`${TITLE} text-4xl leading-none sm:text-6xl`}>
              Yes. It’s on this page.
            </h2>
            <p className="mt-6 text-lg leading-relaxed text-chalk/85">
              Every answer shows you the document, the page and the words it
              came from. If your documents don’t say, you’ll be told that
              instead of a guess.
            </p>
          </div>
        </section>

        <section className="mx-auto flex min-h-svh max-w-6xl items-center justify-center px-5 py-24 sm:px-10 lg:justify-end">
          <form onSubmit={submit} className="w-full max-w-md">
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
        </section>
      </main>
    </>
  );
}
