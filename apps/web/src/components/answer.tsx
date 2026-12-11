"use client";

import { useState } from "react";
import { Button } from "@/components/button";
import { DocumentIcon } from "@/components/icons";
import { PdfViewer } from "@/components/pdf-viewer";
import { fileLink, type Message, type Source } from "@/lib/api";

/** An answer, with the exact words behind each sentence. */
export function AnswerText({
  message,
  token,
}: {
  message: Message;
  token: string;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const { sources } = message;
  const outdated = sources.some((source) => source.outdated);

  function show(number: number) {
    setPicked(number);
    document
      .getElementById(`${message.id}-${number}`)
      ?.scrollIntoView({ block: "nearest" });
  }

  return (
    <article>
      {outdated && (
        <p className="mb-4 rounded-2xl bg-alarm/15 px-5 py-3 text-alarm">
          This answer came from an older version of a document. Ask again to use
          the new one.
        </p>
      )}
      {message.content.split("\n\n").map((paragraph, index) => (
        <p
          key={index}
          className={`mt-3 break-words first-of-type:mt-0 ${index === 0 ? "text-lg leading-relaxed" : "text-dusk"}`}
        >
          {/* Plain text only: nothing in an answer can become a link. */}
          {paragraph.split(/(\[\d+\])/).map((part, n) => {
            const number = Number(/^\[(\d+)\]$/.exec(part)?.[1]);
            if (!sources.some((source) => source.number === number))
              return part;
            return (
              <button
                key={n}
                aria-label={`Show source ${number}`}
                className="mx-0.5 inline-flex size-6 cursor-pointer items-center justify-center rounded-full bg-signal align-baseline text-xs font-semibold text-white transition-colors hover:bg-white hover:text-signal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
                onClick={() => show(number)}
              >
                {number}
              </button>
            );
          })}
        </p>
      ))}
      {sources.length > 0 && (
        <ol aria-label="Sources" className="mt-6 space-y-3">
          {sources.map((source) => (
            <SourceCard
              key={source.number}
              id={`${message.id}-${source.number}`}
              source={source}
              token={token}
              picked={picked === source.number}
            />
          ))}
        </ol>
      )}
    </article>
  );
}

function SourceCard({
  id,
  source,
  token,
  picked,
}: {
  id: string;
  source: Source;
  token: string;
  picked: boolean;
}) {
  const [error, setError] = useState("");
  const [viewing, setViewing] = useState(false);

  async function open() {
    // A PDF opens here, with the quoted words highlighted.
    if (source.page) return setViewing(true);
    setError("");
    // Opened before waiting, or the browser would block it as a pop-up.
    const tab = window.open("about:blank", "_blank");
    if (tab) tab.opener = null;
    try {
      const link = await fileLink(token, source.documentId);
      if (tab) tab.location.href = link;
      else window.location.assign(link);
    } catch (reason) {
      tab?.close();
      setError((reason as Error).message);
    }
  }

  return (
    <li
      id={id}
      className={`glass scroll-mb-32 rounded-3xl p-5 transition-all duration-300 sm:p-6 ${picked ? "!border-signal/70 ring-2 ring-signal/35" : ""}`}
    >
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-signal/20 text-signal-soft ring-1 ring-signal/40">
          <DocumentIcon />
        </span>
        <p className="min-w-0 pt-0.5 text-sm leading-snug">
          <span className="block font-semibold break-words text-chalk">
            {source.title}
          </span>
          <span className="text-dusk">
            Source {source.number}
            {source.page ? `, page ${source.page}` : ""}
            {source.outdated ? ", older version" : ""}
          </span>
        </p>
      </div>
      {/* The quote, marked as it is on the page. */}
      <blockquote className="mt-4 border-l-2 border-[#ffd84a]/80 pl-4 break-words text-chalk/90">
        “{source.quote}”
      </blockquote>
      {!source.outdated && (
        <Button
          label={source.page ? `Open page ${source.page}` : "Open file"}
          className="mt-5 min-h-11 px-5 text-sm"
          onClick={open}
        />
      )}
      {viewing && (
        <PdfViewer
          token={token}
          source={source}
          onClose={() => setViewing(false)}
        />
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-alarm">
          {error}
        </p>
      )}
    </li>
  );
}
