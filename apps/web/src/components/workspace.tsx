"use client";

import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { Button } from "@/components/button";
import { Chat } from "@/components/chat";
import { Documents } from "@/components/documents";
import { Popup } from "@/components/popup";
import { Loading, ProgressBar, Spinner } from "@/components/progress";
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
  const [menu, setMenu] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const token = session.access_token;

  const go = (next: View) => {
    setView(next);
    setMenu(false);
  };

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
        onChange={go}
        email={session.user.email ?? ""}
        onSignOut={() => {
          setMenu(false);
          setLeaving(true);
        }}
        slot={setSlot}
        open={menu}
        onOpen={setMenu}
      />
      {view === "chat" && (
        <div className="arrive flex min-w-0 flex-1 flex-col">
          <Chat
            token={token}
            slot={slot}
            onNavigate={() => setMenu(false)}
            onAddDocuments={() => go("documents")}
          />
        </div>
      )}
      {view === "documents" && (
        <main className="arrive mx-auto w-full max-w-5xl min-w-0 px-5 py-10 sm:px-8 sm:py-12">
          <Documents token={token} />
        </main>
      )}
      {!view && <Waking />}
      {leaving && (
        <Popup title="Sign out?" onClose={() => setLeaving(false)}>
          {(close) => (
            <>
              <p className="mt-3 text-dusk">
                Your documents and chats stay saved. You’ll need your email and
                password to sign in again.
              </p>
              <div className="mt-7 flex flex-wrap justify-end gap-3">
                <Button
                  label="Stay signed in"
                  look="outline"
                  className="min-h-11 px-5"
                  autoFocus
                  onClick={close}
                />
                <Button
                  label="Sign out"
                  look="danger"
                  className="min-h-11 px-5"
                  // "local" signs out this browser even when Supabase is unreachable.
                  onClick={() => void supabase.auth.signOut({ scope: "local" })}
                />
              </div>
            </>
          )}
        </Popup>
      )}
    </div>
  );
}

/** How long a sleeping free server usually takes to start. */
const WAKE_SECONDS = 60;

/** A spinner, and if it takes a while, how long it should still take. */
function Waking() {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(
      () => setSeconds((Date.now() - start) / 1000),
      250,
    );
    return () => clearInterval(timer);
  }, []);

  if (seconds < 3) return <Loading />;
  const left = Math.ceil(WAKE_SECONDS - seconds);
  return (
    <div className="grid flex-1 place-items-center p-8">
      <div role="status" className="w-fit max-w-md">
        <p className="flex items-center gap-3 text-lg">
          <Spinner className="size-6" />
          Waking up the server. This can take a minute.
        </p>
        <ProgressBar
          value={Math.min(0.95, seconds / WAKE_SECONDS)}
          label="Waking up the server"
          className="mt-4"
        />
        <p className="mt-2 text-sm text-dusk tabular-nums">
          {left > 3 ? `About ${left} seconds left` : "Almost there…"}
        </p>
      </div>
    </div>
  );
}
