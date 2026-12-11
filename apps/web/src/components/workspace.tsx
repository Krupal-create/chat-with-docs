"use client";

import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { useCallback, useEffect, useRef, useState } from "react";
import { Backdrop } from "@/components/backdrop";
import { Button } from "@/components/button";
import { Chat } from "@/components/chat";
import { Documents } from "@/components/documents";
import { Popup } from "@/components/popup";
import { Loading, ProgressBar, Spinner } from "@/components/progress";
import { Sidebar, type View } from "@/components/sidebar";
import {
  listChats,
  listDocuments,
  type ChatSummary,
  type DocumentSummary,
} from "@/lib/api";

const RETRY_SECONDS = [1.5, 3, 6, 12];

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
  // Past chats load once, as soon as the person signs in, and stay loaded.
  const [chats, setChats] = useState<ChatSummary[] | null>(null);
  const token = session.access_token;

  // Goes up whenever a document is added, replaced, finished or deleted, so
  // the open chat can reload and mark answers from older versions at once.
  const [changes, setChanges] = useState(0);
  const [reading, setReading] = useState(false);
  const known = useRef<string | null>(null);
  const seen = useCallback((documents: DocumentSummary[]) => {
    const now = documents
      .map(({ id, version }) => `${id}:${version?.number}:${version?.status}`)
      .sort()
      .join("|");
    if (known.current !== null && known.current !== now)
      setChanges((count) => count + 1);
    known.current = now;
    setReading(
      documents.some(
        ({ version }) =>
          !version ||
          version.status === "queued" ||
          version.status === "processing",
      ),
    );
  }, []);

  // The documents page checks while files are read; elsewhere, this does.
  useEffect(() => {
    if (!reading || view === "documents") return;
    const timer = setInterval(
      () => void listDocuments(token).then(seen, () => {}),
      3000,
    );
    return () => clearInterval(timer);
  }, [reading, view, token, seen]);

  const loadChats = useCallback(async () => {
    for (const seconds of [...RETRY_SECONDS, null]) {
      try {
        setChats(await listChats(token));
        return;
      } catch {
        // The server may still be waking up; try again a little later.
        if (seconds === null) return setChats((now) => now ?? []);
        await new Promise((done) => setTimeout(done, seconds * 1000));
      }
    }
  }, [token]);

  useEffect(() => {
    void loadChats();
  }, [loadChats]);

  const go = (next: View) => {
    setView(next);
    setMenu(false);
    // Picks up chats from another tab or device, without hiding the list.
    if (next === "chat") void listChats(token).then(setChats, () => {});
  };

  // Someone with no documents starts by adding one.
  useEffect(() => {
    if (view) return;
    let left = false;
    listDocuments(token)
      .then((documents) => {
        seen(documents);
        return documents.length > 0;
      })
      .catch(() => false)
      .then((any) => {
        if (!left) setView((now) => now ?? (any ? "chat" : "documents"));
      });
    return () => {
      left = true;
    };
  }, [token, view, seen]);

  return (
    // overflow-clip: a page sliding in never adds a scroll bar for a moment.
    <div className="flex min-h-svh flex-col overflow-clip lg:flex-row">
      <Backdrop />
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
      {/* The chat stays open in the background, so going back is instant. */}
      {view && (
        <div
          className={
            view === "chat" ? "arrive flex min-w-0 flex-1 flex-col" : "hidden"
          }
        >
          <Chat
            token={token}
            slot={view === "chat" ? slot : null}
            chats={chats}
            onChatsChange={loadChats}
            documentChanges={changes}
            onWoken={() => setView("chat")}
            onNavigate={() => setMenu(false)}
            onAddDocuments={() => go("documents")}
          />
        </div>
      )}
      {view === "documents" && (
        <main className="arrive mx-auto w-full max-w-5xl min-w-0 px-5 py-10 sm:px-8 sm:py-12">
          <Documents token={token} onDocuments={seen} />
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
