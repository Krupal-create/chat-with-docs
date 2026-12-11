"use client";

import type { Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { AuthForm } from "@/components/auth-form";
import { Intro } from "@/components/intro";
import { Loading } from "@/components/progress";
import { Workspace } from "@/components/workspace";
import { wakeServer } from "@/lib/api";
import { supabase } from "@/lib/supabase";

export default function Home() {
  // undefined = still checking, null = signed out
  const [session, setSession] = useState<Session | null | undefined>();
  // Goes up on each sign-out, to play the opening animation again.
  const [intro, setIntro] = useState(0);

  useEffect(wakeServer, []);

  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === "SIGNED_OUT") {
        // Hide the brand before the next paint, as on a fresh page load.
        document.documentElement.dataset.intro = "";
        setIntro((count) => count + 1);
      }
      setSession(next);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  if (!supabase) {
    return (
      <p className="p-8">
        The app isn’t connected to Supabase yet. Stop it, run{" "}
        <code className="font-mono">npm run setup</code>, then start it again.
      </p>
    );
  }
  const ready = session !== undefined;
  return (
    <>
      <Intro key={intro} ready={ready} />
      {!ready ? (
        <div className="flex min-h-svh">
          <Loading />
        </div>
      ) : !session ? (
        <AuthForm supabase={supabase} />
      ) : (
        // The key clears everything on screen when a different person signs in.
        <Workspace
          key={session.user.id}
          supabase={supabase}
          session={session}
        />
      )}
    </>
  );
}
