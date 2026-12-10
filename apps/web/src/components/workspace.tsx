"use client";

import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { apiGet } from "@/lib/api";

type DocumentSummary = { id: string; title: string; status: string | null };

export function Workspace({
  supabase,
  session,
}: {
  supabase: SupabaseClient;
  session: Session;
}) {
  const [documents, setDocuments] = useState<DocumentSummary[] | null>(null);
  const [error, setError] = useState("");
  const token = session.access_token;

  useEffect(() => {
    let current = true;
    apiGet<{ documents: DocumentSummary[] }>("/api/documents", token)
      .then((body) => {
        if (!current) return;
        setDocuments(body.documents);
        setError("");
      })
      .catch((reason: Error) => {
        if (current) setError(reason.message);
      });
    return () => {
      current = false;
    };
  }, [token]);

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-slate-200 bg-white px-6 py-3">
        <p className="font-semibold tracking-tight">Chat with your documents</p>
        <div className="flex min-w-0 items-center gap-4 text-sm">
          <span className="truncate text-slate-600">{session.user.email}</span>
          <button
            className="min-h-11 shrink-0 cursor-pointer font-medium text-blue-900 underline underline-offset-4"
            // "local" signs out this browser even when Supabase is unreachable.
            onClick={() => supabase.auth.signOut({ scope: "local" })}
          >
            Sign out
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-6 py-12">
        <h1 className="text-3xl font-semibold tracking-tight">
          Your documents
        </h1>
        {error ? (
          <p role="alert" className="mt-4 text-red-700">
            {error}
          </p>
        ) : !documents ? (
          <p role="status" className="mt-4 text-slate-500">
            Loading…
          </p>
        ) : documents.length === 0 ? (
          <p className="mt-4 text-slate-600">You have no documents yet.</p>
        ) : (
          <ul className="mt-6 divide-y divide-slate-200">
            {documents.map((doc) => (
              <li key={doc.id} className="py-3">
                {doc.title}
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
