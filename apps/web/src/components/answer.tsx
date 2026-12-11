"use client";

import { useState } from "react";
import { Button } from "@/components/button";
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
      className={`scroll-mb-32 rounded-2xl border p-5 transition-colors ${picked ? "border-signal bg-signal/10" : "border-edge"}`}
    >
      <p className="text-sm">
        <span className="font-semibold break-words">
          {source.number}. {source.title}
        </span>
        <span className="text-dusk">
          {source.page ? `, page ${source.page}` : ""}
          {source.outdated ? ", older version" : ""}
        </span>
      </p>
      <blockquote className="mt-2 break-words text-dusk">
        “{source.quote}”
      </blockquote>
      {!source.outdated && (
        <Button
          label={source.page ? `Open page ${source.page}` : "Open file"}
          look="link"
          className="mt-2 min-h-11 text-sm"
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
        <p role="alert" className="text-sm text-alarm">
          {error}
        </p>
      )}
    </li>
  );
}
