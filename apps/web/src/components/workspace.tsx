"use client";

import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { Chat } from "@/components/chat";
import { Documents } from "@/components/documents";
import { Sidebar, type View } from "@/components/sidebar";
import { listDocuments } from "@/lib/api";

export function Workspace({
  supabase,
  session,
}: {
  supabase: SupabaseClient;
  session: Session;
}) {
  const [view, setView] = useState<View | null>(null);
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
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
    <div className="flex min-h-svh flex-col lg:flex-row">
      <Sidebar
        view={view}
        onChange={setView}
        email={session.user.email ?? ""}
        // "local" signs out this browser even when Supabase is unreachable.
        onSignOut={() => void supabase.auth.signOut({ scope: "local" })}
        slot={setSlot}
      />
      {view === "chat" && (
        <div className="arrive flex min-w-0 flex-1 flex-col">
          <Chat
            token={token}
            slot={slot}
            onAddDocuments={() => setView("documents")}
          />
        </div>
      )}
      {view === "documents" && (
        <main className="arrive mx-auto w-full max-w-3xl min-w-0 px-6 py-12">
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
