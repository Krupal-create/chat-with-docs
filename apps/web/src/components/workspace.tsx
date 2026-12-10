"use client";

import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { Button } from "@/components/button";
import { Documents } from "@/components/documents";

export function Workspace({
  supabase,
  session,
}: {
  supabase: SupabaseClient;
  session: Session;
}) {
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-edge px-6 py-3">
        <p className="font-semibold tracking-tight">Chat with your documents</p>
        <div className="flex min-w-0 items-center gap-4 text-sm">
          <span className="truncate text-dusk">{session.user.email}</span>
          <Button
            label="Sign out"
            className="min-h-11 shrink-0 px-5"
            // "local" signs out this browser even when Supabase is unreachable.
            onClick={() => supabase.auth.signOut({ scope: "local" })}
          />
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-6 py-12">
        <Documents token={session.access_token} />
      </main>
    </>
  );
}
