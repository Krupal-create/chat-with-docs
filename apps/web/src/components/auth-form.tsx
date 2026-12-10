"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import Image from "next/image";
import { useState, type FormEvent } from "react";
import policyMarked from "@/assets/policy-marked.webp";
import policy from "@/assets/policy.webp";

const PHOTO_SIZES = "(min-width: 1024px) calc(100vw - 30rem), 100vw";

const FIELD =
  "mt-2 block h-12 w-full rounded-md border border-line bg-white px-3.5 text-base focus:border-ink focus:outline-2 focus:outline-ink";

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
    <main className="grid min-h-dvh lg:grid-cols-[1fr_30rem]">
      <section className="relative isolate min-h-[30rem] overflow-hidden bg-night sm:min-h-[36rem]">
        <Image
          src={policy}
          alt="A long insurance policy on a desk at night."
          fill
          preload
          sizes={PHOTO_SIZES}
          className="-z-20 object-cover object-[50%_60%] lg:object-[50%_40%]"
        />
        <Image
          src={policyMarked}
          alt="One line is highlighted: Your newborn baby is covered from the very first day, at no extra cost."
          fill
          preload
          sizes={PHOTO_SIZES}
          className="marker-sweep -z-20 object-cover object-[50%_60%] lg:object-[50%_40%]"
        />
        <div className="absolute inset-x-0 top-0 -z-10 h-2/3 bg-linear-to-b from-night/85 via-night/60 to-transparent" />

        <div className="px-6 pt-8 text-white sm:px-12 lg:px-16 lg:pt-12">
          <p className="font-semibold">Chat with your documents</p>
          <h1 className="mt-8 max-w-[14ch] font-serif text-[2.6rem] leading-[1.04] font-medium tracking-[-0.02em] text-balance sm:max-w-[18ch] sm:text-6xl lg:mt-14 xl:text-7xl">
            The line that lets you sleep is on page 41.
          </h1>
          <p className="mt-5 hidden max-w-[46ch] text-lg leading-relaxed text-white/90 xl:block">
            You don’t have to read the other 63. Ask in your own words, and see
            the page your answer came from.
          </p>
        </div>
      </section>

      <section className="flex items-center justify-center px-6 py-14 sm:px-12">
        <form onSubmit={submit} className="w-full max-w-sm">
          <h2 className="font-serif text-4xl font-medium tracking-tight">
            {isNew ? "Create your account" : "Welcome back"}
          </h2>
          <p className="mt-3 text-muted">
            Your documents stay private to your account.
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
            <p id="password-help" className="mt-1.5 text-sm text-muted">
              At least 8 characters
            </p>
          )}

          <p role="alert" className="mt-4 text-sm text-red-700 empty:hidden">
            {message}
          </p>

          <button
            disabled={busy}
            className="mt-6 h-12 w-full cursor-pointer rounded-md bg-marker text-base font-semibold text-ink hover:bg-marker-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-wait disabled:opacity-60"
          >
            {busy ? "Please wait…" : isNew ? "Create account" : "Sign in"}
          </button>
          <p className="mt-5 text-sm text-muted">
            {isNew ? "Already have an account?" : "New here?"}{" "}
            <button
              type="button"
              className="min-h-11 cursor-pointer font-medium text-ink underline underline-offset-4"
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
