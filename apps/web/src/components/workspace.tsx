"use client";

import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { Button } from "@/components/button";
import { Chat } from "@/components/chat";
import { Documents } from "@/components/documents";
import { listDocuments } from "@/lib/api";

type View = "chat" | "documents";

export function Workspace({
  supabase,
  session,
}: {
  supabase: SupabaseClient;
  session: Session;
}) {
  const [view, setView] = useState<View | null>(null);
  const [slow, setSlow] = useState(false);
  const token = session.access_token;

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(timer);
  }, []);

  // Someone with no documents starts by adding one.
  useEffect(() => {
    if (view) return;
    let left = false;
    listDocuments(token)
      .then((documents) => documents.length > 0)
      .catch(() => false)
      .then((any) => {
        if (!left) setView((now) => now ?? (any ? "chat" : "documents"));
      });
    return () => {
      left = true;
    };
  }, [token, view]);

  return (
    <div className="flex min-h-svh flex-col">
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-edge px-5 py-3 sm:px-6">
        <nav className="flex gap-1" aria-label="Main">
          {(["chat", "documents"] as const).map((name) => (
            <button
              key={name}
              aria-current={view === name ? "page" : undefined}
              className="min-h-11 cursor-pointer rounded-full px-4 font-semibold text-dusk transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-signal aria-[current]:bg-edge/60 aria-[current]:text-white"
              onClick={() => setView(name)}
            >
              {name === "chat" ? "Chat" : "Documents"}
            </button>
          ))}
        </nav>
        <div className="flex min-w-0 items-center gap-4 text-sm">
          <span className="truncate text-dusk max-sm:hidden">
            {session.user.email}
          </span>
          <Button
            label="Sign out"
            className="min-h-11 shrink-0 px-5"
            // "local" signs out this browser even when Supabase is unreachable.
            onClick={() => supabase.auth.signOut({ scope: "local" })}
          />
        </div>
      </header>
      {view === "chat" && (
        <Chat token={token} onAddDocuments={() => setView("documents")} />
      )}
      {view === "documents" && (
        <main className="mx-auto w-full max-w-3xl px-6 py-12">
          <Documents token={token} />
        </main>
      )}
      {!view && (
        <p role="status" className="p-8 text-dusk">
          {slow ? "Waking up the server. This can take a minute." : "Loading…"}
        </p>
      )}
    </div>
  );
}
