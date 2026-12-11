"use client";

import type { Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { AuthForm } from "@/components/auth-form";
import { Loading } from "@/components/progress";
import { Workspace } from "@/components/workspace";
import { wakeServer } from "@/lib/api";
import { supabase } from "@/lib/supabase";

export default function Home() {
  // undefined = still checking, null = signed out
  const [session, setSession] = useState<Session | null | undefined>();

  useEffect(wakeServer, []);

  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_event, next) =>
      setSession(next),
    );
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
  if (session === undefined) {
    return (
      <div className="flex min-h-svh">
        <Loading />
      </div>
    );
  }
  if (!session) return <AuthForm supabase={supabase} />;
  // The key clears everything on screen when a different person signs in.
  return (
    <Workspace key={session.user.id} supabase={supabase} session={session} />
  );
}
