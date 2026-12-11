"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { Brand } from "@/components/brand";
import { Button } from "@/components/button";
import { PasswordField } from "@/components/password-field";

const FIELD =
  "block h-12 w-full rounded-lg border border-edge bg-night/70 px-4 text-base text-chalk focus:border-signal focus:outline-2 focus:outline-signal";
const CLOSED =
  "top-[2.375rem] left-5 translate-x-0 scale-100 sm:top-[2.875rem] sm:left-10";
// The form covers the right 42rem on a computer, and everything on a phone.
const OPEN =
  "top-[6.5rem] left-1/2 -translate-x-1/2 scale-125 lg:top-1/2 lg:left-[calc((100vw-42rem)/2)] lg:scale-[1.6] xl:scale-[2.1] 2xl:scale-[2.6]";
const TITLE = "font-display font-semibold tracking-[-0.03em] text-balance";

export function AuthForm({ supabase }: { supabase: SupabaseClient }) {
  const [mode, setMode] = useState<"sign-up" | "sign-in">("sign-up");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const isNew = mode === "sign-up";
  const canvas = useRef<HTMLCanvasElement>(null);
  const email = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const switching = useRef(false);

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

  /** Slides one form out to the left, and the other in from the right. */
  async function switchMode() {
    if (switching.current) return;
    const swap = () =>
      flushSync(() => {
        setMode(isNew ? "sign-in" : "sign-up");
        setMessage("");
      });
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!form.current || still) return swap();
    switching.current = true;
    const here = { opacity: 1, transform: "none" };
    const out = form.current.animate(
      [here, { opacity: 0, transform: "translateX(-40px)" }],
      { duration: 220, easing: "ease-in", fill: "forwards" },
    );
    await out.finished.catch(() => {});
    swap();
    out.cancel();
    form.current?.animate(
      [{ opacity: 0, transform: "translateX(40px)" }, here],
      { duration: 420, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
    switching.current = false;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const credentials = {
      email: String(fields.get("email")).trim(),
      password: String(fields.get("password")),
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
        <header className="fixed inset-x-0 top-0 z-10 flex items-center justify-end bg-linear-to-b from-night from-40% to-transparent px-5 pt-4 pb-8 sm:px-10 sm:pt-6 sm:pb-12">
          <Button
            label="Sign in"
            className="min-h-11 px-5"
            onClick={() => openForm("sign-in")}
          />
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
          <Button
            label="Create account"
            look="signature"
            className="mt-9 h-13 px-7 text-lg"
            onClick={() => openForm("sign-up")}
          />
        </main>
      </div>

      {/* Slides to the middle of the free space, and grows, when the form opens. */}
      <p
        className={`pointer-events-none fixed z-30 -translate-y-1/2 whitespace-nowrap transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] [text-shadow:0_2px_18px_rgb(20_13_32/0.9)] motion-reduce:transition-none ${open ? OPEN : CLOSED}`}
      >
        <Brand />
      </p>

      <div className="pointer-events-none fixed inset-0 z-20 overflow-clip">
        <div
          inert={!open}
          className={`absolute inset-y-0 right-0 flex w-full flex-col overflow-y-auto bg-night/90 px-5 transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none sm:px-10 lg:max-w-2xl lg:bg-transparent lg:bg-linear-to-l lg:from-night lg:from-80% lg:to-transparent lg:pr-12 lg:pl-40 ${open ? "pointer-events-auto" : "translate-x-full"}`}
        >
          <Button
            label="Back"
            className="mt-4 min-h-11 self-end px-5 sm:mt-6"
            onClick={() => setOpen(false)}
          />
          <form
            ref={form}
            onSubmit={submit}
            autoComplete="off"
            className="m-auto w-full max-w-md pt-20 pb-10 lg:py-10"
          >
            <h2 className={`${TITLE} text-4xl leading-none sm:text-5xl`}>
              {isNew ? "Create your account" : "Welcome back"}
            </h2>
            <p className="mt-4 text-dusk">
              Your documents stay private to your account.
            </p>

            <label
              htmlFor="email"
              className="mt-8 mb-2 block text-sm font-medium"
            >
              Email
            </label>
            <input
              className={FIELD}
              ref={email}
              id="email"
              name="email"
              type="email"
              autoComplete="off"
              required
            />
            <label
              htmlFor="password"
              className="mt-5 mb-2 block text-sm font-medium"
            >
              Password
            </label>
            <PasswordField
              className={FIELD}
              id="password"
              name="password"
              minLength={isNew ? 8 : undefined}
              aria-describedby={isNew ? "password-help" : undefined}
              required
            />
            {isNew && (
              <p id="password-help" className="mt-1.5 text-sm text-dusk">
                At least 8 characters
              </p>
            )}

            <p role="alert" className="mt-4 text-sm text-alarm empty:hidden">
              {message}
            </p>

            <Button
              label={
                busy ? "Please wait…" : isNew ? "Create account" : "Sign in"
              }
              look={isNew ? "signature" : "solid"}
              disabled={busy}
              className="mt-6 h-12 w-full"
            />
            <p className="mt-5 text-sm text-dusk">
              {isNew ? "Already have an account?" : "New here?"}{" "}
              <Button
                label={isNew ? "Sign in" : "Create account"}
                type="button"
                look="link"
                className="min-h-11 text-chalk"
                onClick={switchMode}
              />
            </p>
          </form>
        </div>
      </div>
    </>
  );
}
