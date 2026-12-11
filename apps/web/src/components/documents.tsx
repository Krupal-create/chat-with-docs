"use client";

import {
  useCallback,
  useDeferredValue,
  useEffect,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/button";
import { CloseIcon, SearchIcon } from "@/components/icons";
import { Popup } from "@/components/popup";
import { Loading, ProgressBar } from "@/components/progress";
import {
  deleteDocument,
  listDocuments,
  uploadDocument,
  type DocumentSummary,
} from "@/lib/api";

const ACCEPT = ".pdf,.docx,.txt,.md,.csv";
const MAX_MEGABYTES = 25;

type Question = { id: number; file: File; existing: DocumentSummary };
type Problem = { id: number; text: string };
/** sent: how much of the file has reached the server, from 0 to 1. */
type Upload = { id: number; name: string; sent: number; saved: boolean };

let nextId = 0;

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

function size(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function Documents({ token }: { token: string }) {
  const [documents, setDocuments] = useState<DocumentSummary[] | null>(null);
  const [error, setError] = useState("");
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [dragging, setDragging] = useState(false);
  const [search, setSearch] = useState("");
  const typed = useDeferredValue(search.trim().toLowerCase());
  const picker = useRef<HTMLInputElement>(null);
  // Set while picking a newer version of one document.
  const replacing = useRef<DocumentSummary | null>(null);

  const load = useCallback(async () => {
    try {
      setDocuments(await listDocuments(token));
      setError("");
    } catch (reason) {
      setError((reason as Error).message);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  // Check again while files are still being read.
  const reading = documents?.some(
    ({ version }) =>
      !version ||
      version.status === "queued" ||
      version.status === "processing",
  );
  useEffect(() => {
    if (!reading) return;
    const timer = setInterval(load, 3000);
    return () => clearInterval(timer);
  }, [reading, load]);

  function addProblem(text: string) {
    setProblems((now) => [...now, { id: nextId++, text }]);
  }

  async function upload(file: File, replaces?: string) {
    const id = nextId++;
    const change = (update: Partial<Upload>) =>
      setUploads((now) =>
        now.map((item) => (item.id === id ? { ...item, ...update } : item)),
      );
    setUploads((now) => [
      ...now,
      { id, name: file.name, sent: 0, saved: false },
    ]);
    try {
      await uploadDocument(token, file, replaces, (sent) => change({ sent }));
      change({ sent: 1, saved: true });
      await load();
      // Long enough to see the bar reach 100%.
      await new Promise((done) => setTimeout(done, 700));
    } catch (reason) {
      addProblem(`${file.name}: ${(reason as Error).message}`);
    } finally {
      setUploads((now) => now.filter((item) => item.id !== id));
    }
  }

  async function addFiles(files: File[]) {
    setProblems([]);
    for (const file of files) {
      if (file.size > MAX_MEGABYTES * 1024 * 1024) {
        addProblem(
          `${file.name} is too big. The limit is ${MAX_MEGABYTES} MB.`,
        );
        continue;
      }
      const existing = documents?.find((doc) => sameName(doc.title, file.name));
      if (existing)
        setQuestions((now) => [...now, { id: nextId++, file, existing }]);
      else await upload(file);
    }
  }

  function answer(question: Question, replace: boolean) {
    setQuestions((now) => now.filter(({ id }) => id !== question.id));
    void upload(question.file, replace ? question.existing.id : undefined);
  }

  function pick(replace: DocumentSummary | null) {
    replacing.current = replace;
    if (!picker.current) return;
    picker.current.multiple = !replace;
    picker.current.click();
  }

  async function remove(id: string) {
    try {
      await deleteDocument(token, id);
      setDocuments((now) => now?.filter((doc) => doc.id !== id) ?? null);
    } catch (reason) {
      addProblem((reason as Error).message);
      await load();
    }
  }

  return (
    <section
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        void addFiles(Array.from(event.dataTransfer.files));
      }}
    >
      <h1 className="font-display text-5xl font-semibold tracking-tight">
        Your documents
      </h1>

      <div
        className={`mt-8 rounded-2xl border border-dashed px-6 py-10 text-center transition-colors ${dragging ? "border-signal bg-signal/15" : "border-edge"}`}
      >
        <p className="text-lg">Drop files here, or</p>
        <Button
          label="Choose files"
          className="mt-4 h-12 px-7"
          onClick={() => pick(null)}
        />
        <p className="mt-4 text-sm text-dusk">
          PDF, Word, text, Markdown or CSV, up to {MAX_MEGABYTES} MB each
        </p>
        <input
          ref={picker}
          type="file"
          accept={ACCEPT}
          className="hidden"
          aria-label="Choose files"
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = ""; // so the same file can be picked again
            const [file] = files;
            if (!file) return;
            if (replacing.current) void upload(file, replacing.current.id);
            else void addFiles(files);
          }}
        />
      </div>

      {uploads.length > 0 && (
        <ul aria-label="Uploads" className="mt-6 space-y-3">
          {uploads.map((item) => (
            <UploadRow key={item.id} upload={item} />
          ))}
        </ul>
      )}
      <div role="alert">
        {[...(error ? [{ id: -1, text: error }] : []), ...problems].map(
          ({ id, text }) => (
            <p key={id} className="mt-4 text-alarm">
              {text}
            </p>
          ),
        )}
      </div>

      {questions.map((question) => (
        <div key={question.id} className="mt-4 rounded-2xl bg-edge/40 p-5">
          <p>
            You already have <strong>{question.existing.title}</strong>. If this
            is a newer version, answers will stop using the old one.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button
              label="Replace the old one"
              className="min-h-11 px-5"
              onClick={() => answer(question, true)}
            />
            <Button
              label="Keep both"
              look="outline"
              className="min-h-11 px-5"
              onClick={() => answer(question, false)}
            />
          </div>
        </div>
      ))}

      {!documents && !error && (
        <div className="mt-8 flex">
          <Loading label="Loading your documents" />
        </div>
      )}
      {documents && documents.length > 0 && (
        <Search
          value={search}
          onChange={setSearch}
          found={
            documents.filter((doc) => doc.title.toLowerCase().includes(typed))
              .length
          }
          total={documents.length}
        />
      )}
      {documents && documents.length > 0 && (
        <ul className="mt-2 divide-y divide-edge">
          {documents
            .filter((doc) => doc.title.toLowerCase().includes(typed))
            .map((doc) => (
              <Row
                key={doc.id}
                doc={doc}
                onReplace={() => pick(doc)}
                onDelete={() => remove(doc.id)}
              />
            ))}
        </ul>
      )}
    </section>
  );
}

function Row({
  doc,
  onReplace,
  onDelete,
}: {
  doc: DocumentSummary;
  onReplace: () => void;
  onDelete: () => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const { version } = doc;

  const details = version
    ? [
        version.pages &&
          `${version.pages} ${version.pages === 1 ? "page" : "pages"}`,
        size(version.bytes),
        version.number > 1 && `version ${version.number}`,
      ]
        .filter(Boolean)
        .join(", ")
    : "";

  return (
    <li className="py-5">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-64">
          <p className="font-semibold break-words">{doc.title}</p>
          <p className="mt-1 text-sm text-dusk">
            <Status version={version} />
            {details && `, ${details}`}
          </p>
          {version?.message && (
            <p
              className={`mt-1 text-sm ${version.status === "failed" ? "text-alarm" : "text-dusk"}`}
            >
              {version.message}
            </p>
          )}
        </div>
        <div className="flex gap-3 text-sm">
          <Button
            label="New version"
            look="outline"
            className="min-h-11 px-4"
            aria-label={`Upload a new version of ${doc.title}`}
            onClick={onReplace}
          />
          <Button
            label="Delete"
            look="dangerOutline"
            className="min-h-11 px-4"
            aria-label={`Delete ${doc.title}`}
            aria-haspopup="dialog"
            onClick={() => setConfirming(true)}
          />
        </div>
      </div>
      {confirming && (
        <Popup
          title={`Delete ${doc.title}?`}
          onClose={() => setConfirming(false)}
        >
          {(close) => (
            <>
              <p className="mt-3 text-dusk">
                Every answer that used it will be deleted too. This can’t be
                undone.
              </p>
              <div className="mt-7 flex flex-wrap justify-end gap-3">
                <Button
                  label="Keep it"
                  look="outline"
                  className="min-h-11 px-5"
                  autoFocus
                  onClick={close}
                />
                <Button
                  label={deleting ? "Deleting…" : "Delete for good"}
                  look="danger"
                  disabled={deleting}
                  className="min-h-11 px-5"
                  onClick={async () => {
                    setDeleting(true);
                    await onDelete();
                    setDeleting(false);
                    close();
                  }}
                />
              </div>
            </>
          )}
        </Popup>
      )}
    </li>
  );
}

function Status({ version }: { version: DocumentSummary["version"] }) {
  switch (version?.status) {
    case "ready":
      return <span className="text-chalk">Ready</span>;
    case "failed":
      return <span className="text-alarm">Can’t be used</span>;
    case "processing":
      return <>Being read now</>;
    default:
      return <>Waiting to be read</>;
  }
}

/** The share of the bar for sending the file. Saving it fills the rest. */
const SENDING = 0.8;

/**
 * One file on its way, with a bar that fills smoothly and its percentage.
 * Small files arrive at once, so the bar moves at a steady pace instead of
 * jumping, and keeps creeping while the server saves the file.
 */
function UploadRow({ upload }: { upload: Upload }) {
  const [shown, setShown] = useState(0);
  const latest = useRef(upload);
  latest.current = upload;

  useEffect(() => {
    let frame = 0;
    let before = performance.now();
    let saving = 0; // seconds since the whole file was sent
    const step = (now: number) => {
      const seconds = Math.min(0.1, (now - before) / 1000);
      before = now;
      const { sent, saved } = latest.current;
      if (sent >= 1) saving += seconds;
      const goal = saved
        ? 1
        : sent < 1
          ? sent * SENDING
          : SENDING + (0.98 - SENDING) * (1 - Math.exp(-saving / 3));
      setShown((value) =>
        value >= goal
          ? value
          : Math.min(
              goal,
              value + Math.max(0.004, (goal - value) * seconds * 5),
            ),
      );
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, []);

  const percent = Math.floor(shown * 100);
  const words =
    percent >= 100 ? "Done" : shown < SENDING ? "Uploading" : "Saving";
  return (
    <li className="rounded-2xl border border-edge bg-night/60 p-4 backdrop-blur-md">
      <div className="flex items-baseline justify-between gap-4 text-sm">
        <span className="truncate font-medium">{upload.name}</span>
        <span className="shrink-0 text-dusk tabular-nums">
          {words} <span className="font-semibold text-chalk">{percent}%</span>
        </span>
      </div>
      <ProgressBar
        value={shown}
        label={`Uploading ${upload.name}`}
        className="mt-3"
        instant
      />
    </li>
  );
}

/** Finds a document by name, to upload a new version of it or delete it. */
function Search({
  value,
  onChange,
  found,
  total,
}: {
  value: string;
  onChange: (value: string) => void;
  found: number;
  total: number;
}) {
  const box = useRef<HTMLInputElement>(null);
  return (
    <div className="mt-10">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="relative w-full sm:max-w-sm">
          <span className="pointer-events-none absolute top-1/2 left-4 z-10 -translate-y-1/2 text-dusk">
            <SearchIcon />
          </span>
          <input
            ref={box}
            type="search"
            value={value}
            placeholder="Search your documents"
            aria-label="Search your documents"
            autoComplete="off"
            className="h-12 w-full appearance-none rounded-full border border-edge bg-night/60 pr-12 pl-12 text-base backdrop-blur-md placeholder:text-dusk focus:border-signal focus:outline-2 focus:outline-signal [&::-webkit-search-cancel-button]:hidden"
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") onChange("");
            }}
          />
          {value && (
            <button
              type="button"
              aria-label="Clear the search"
              className="absolute top-1/2 right-1.5 flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-dusk transition-colors hover:bg-edge/60 hover:text-white focus-visible:outline-2 focus-visible:outline-signal"
              onClick={() => {
                onChange("");
                box.current?.focus();
              }}
            >
              <CloseIcon />
            </button>
          )}
        </div>
        <p aria-live="polite" className="text-sm text-dusk tabular-nums">
          {value.trim()
            ? `${found} of ${total} ${total === 1 ? "document" : "documents"}`
            : `${total} ${total === 1 ? "document" : "documents"}`}
        </p>
      </div>
      {value.trim() && found === 0 && (
        <p className="mt-6 text-dusk">
          No document has “{value.trim()}” in its name.
        </p>
      )}
    </div>
  );
}
