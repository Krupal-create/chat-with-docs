"use client";

import {
  useCallback,
  useDeferredValue,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Button } from "@/components/button";
import { CloseIcon, SearchIcon, UploadIcon } from "@/components/icons";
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
const PER_PAGE = 5;
/** From this many documents, a button deletes them all at once. */
const DELETE_ALL_FROM = 2;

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

export function Documents({
  token,
  onDocuments,
}: {
  token: string;
  /** Hears about every change to the list, so the chat can catch up. */
  onDocuments: (documents: DocumentSummary[]) => void;
}) {
  const [documents, setDocuments] = useState<DocumentSummary[] | null>(null);
  const [error, setError] = useState("");
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [dragging, setDragging] = useState(false);
  const [search, setSearch] = useState("");
  const typed = useDeferredValue(search.trim().toLowerCase());
  const [page, setPage] = useState(1);
  const matching =
    documents?.filter((doc) => doc.title.toLowerCase().includes(typed)) ?? [];
  const pages = Math.max(1, Math.ceil(matching.length / PER_PAGE));
  // After a delete or a new search, stay on a page that still exists.
  const shownPage = Math.min(page, pages);
  const onPage = matching.slice(
    (shownPage - 1) * PER_PAGE,
    shownPage * PER_PAGE,
  );
  const picker = useRef<HTMLInputElement>(null);
  const addFilesRef = useRef<(files: File[]) => void>(() => {});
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

  const tell = useRef(onDocuments);
  tell.current = onDocuments;
  useEffect(() => {
    if (documents) tell.current(documents);
  }, [documents]);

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

  // Files can be dropped anywhere on the page, not only on the box.
  useEffect(() => {
    let depth = 0;
    const hasFiles = (event: DragEvent) =>
      event.dataTransfer?.types.includes("Files") ?? false;
    const onEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth++;
      setDragging(true);
    };
    const onOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    };
    const onLeave = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth = 0;
      setDragging(false);
      addFilesRef.current(Array.from(event.dataTransfer?.files ?? []));
    };
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, []);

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

  addFilesRef.current = (files) => void addFiles(files);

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

  /** Deletes every document, one at a time, showing how far it has got. */
  async function removeAll(onStep: (done: number) => void) {
    const all = documents ?? [];
    let done = 0;
    for (const doc of all) {
      try {
        await deleteDocument(token, doc.id);
      } catch (reason) {
        addProblem(`${doc.title}: ${(reason as Error).message}`);
      }
      onStep(++done);
    }
    setSearch("");
    setPage(1);
    await load();
  }

  return (
    <section>
      <h1 className="font-display text-5xl font-semibold tracking-tight">
        Your documents
      </h1>

      <div
        className={`glass mt-8 rounded-3xl px-6 py-10 text-center transition-all duration-300 ${dragging ? "scale-[1.01] !border-signal !bg-signal/20 ring-4 ring-signal/30" : ""}`}
      >
        <span
          className={`mx-auto grid size-14 place-items-center rounded-2xl bg-signal/20 text-signal-soft ring-1 ring-signal/40 transition-transform duration-300 ${dragging ? "-translate-y-1 scale-110" : ""}`}
        >
          <UploadIcon />
        </span>
        <p className="mt-4 text-lg font-medium">
          {dragging ? "Drop to upload" : "Drag files here, or"}
        </p>
        <Button
          label="Choose files"
          className={`mt-4 h-12 px-7 transition-opacity ${dragging ? "opacity-0" : ""}`}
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
          onChange={(value) => {
            setSearch(value);
            setPage(1);
          }}
          found={matching.length}
          total={documents.length}
        >
          {documents.length >= DELETE_ALL_FROM && (
            <DeleteAll count={documents.length} onDelete={removeAll} />
          )}
        </Search>
      )}
      {documents && documents.length > 0 && (
        <ul className="mt-2 divide-y divide-edge">
          {onPage.map((doc) => (
            <Row
              key={doc.id}
              doc={doc}
              onReplace={() => pick(doc)}
              onDelete={() => remove(doc.id)}
            />
          ))}
        </ul>
      )}
      {pages > 1 && (
        <Pages
          page={shownPage}
          pages={pages}
          first={(shownPage - 1) * PER_PAGE + 1}
          last={Math.min(shownPage * PER_PAGE, matching.length)}
          total={matching.length}
          onChange={setPage}
        />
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
  // A new version waits until this one has been read, or has failed.
  const settled = version?.status === "ready" || version?.status === "failed";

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
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-dusk">
            <Status version={version} />
            {details && <span>{details}</span>}
          </div>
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
            title={settled ? undefined : "Available once this one is ready"}
            disabled={!settled}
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

const PILL =
  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1";

function Status({ version }: { version: DocumentSummary["version"] }) {
  switch (version?.status) {
    case "ready":
      return (
        <span
          className={`${PILL} bg-emerald-400/15 text-emerald-300 ring-emerald-400/35`}
        >
          Ready
        </span>
      );
    case "failed":
      return (
        <span className={`${PILL} bg-alarm/15 text-alarm ring-alarm/35`}>
          Can’t be used
        </span>
      );
    case "processing":
      return (
        <span
          className={`${PILL} bg-amber-300/15 text-amber-200 ring-amber-300/35`}
        >
          Being read now
        </span>
      );
    default:
      return (
        <span
          className={`${PILL} bg-signal/15 text-signal-soft ring-signal/35`}
        >
          Waiting to be read
        </span>
      );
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
  children,
}: {
  value: string;
  onChange: (value: string) => void;
  found: number;
  total: number;
  /** Shown beside the count. */
  children?: ReactNode;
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
        <div className="flex items-center gap-4">
          <p aria-live="polite" className="text-sm text-dusk tabular-nums">
            {value.trim()
              ? `${found} of ${total} ${total === 1 ? "document" : "documents"}`
              : `${total} ${total === 1 ? "document" : "documents"}`}
          </p>
          {children}
        </div>
      </div>
      {value.trim() && found === 0 && (
        <p className="mt-6 text-dusk">
          No document has “{value.trim()}” in its name.
        </p>
      )}
    </div>
  );
}

/** Moves between pages of documents. */
function Pages({
  page,
  pages,
  first,
  last,
  total,
  onChange,
}: {
  page: number;
  pages: number;
  first: number;
  last: number;
  total: number;
  onChange: (page: number) => void;
}) {
  return (
    <nav
      aria-label="Pages of documents"
      className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-edge pt-6"
    >
      <p className="text-sm text-dusk tabular-nums">
        {first}–{last} of {total}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          label="Previous"
          look="outline"
          className="min-h-11 px-4 text-sm"
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
        />
        {Array.from({ length: pages }, (_, index) => index + 1).map(
          (number) => (
            <button
              key={number}
              aria-label={`Page ${number}`}
              aria-current={number === page ? "page" : undefined}
              className="grid size-11 cursor-pointer place-items-center rounded-full text-sm font-semibold text-dusk tabular-nums transition-colors hover:bg-edge/60 hover:text-white focus-visible:outline-2 focus-visible:outline-signal aria-[current]:bg-signal aria-[current]:text-white"
              onClick={() => onChange(number)}
            >
              {number}
            </button>
          ),
        )}
        <Button
          label="Next"
          look="outline"
          className="min-h-11 px-4 text-sm"
          disabled={page >= pages}
          onClick={() => onChange(page + 1)}
        />
      </div>
    </nav>
  );
}

/** Deletes every document, after asking first. */
function DeleteAll({
  count,
  onDelete,
}: {
  count: number;
  onDelete: (onStep: (done: number) => void) => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState<number | null>(null);
  return (
    <>
      <Button
        label="Delete all"
        look="danger"
        className="min-h-11 px-5 text-sm shadow-lg shadow-danger/20 transition-all enabled:hover:-translate-y-px enabled:hover:shadow-danger/40"
        onClick={() => setConfirming(true)}
      />
      {confirming && (
        <Popup
          title={`Delete all ${count} documents?`}
          onClose={() => setConfirming(false)}
        >
          {(close) => (
            <>
              <p className="mt-3 text-dusk">
                Every document, every older version, and every answer that used
                them will be deleted. This can’t be undone.
              </p>
              {done !== null && (
                <ProgressBar
                  value={done / count}
                  label="Deleting documents"
                  className="mt-5"
                />
              )}
              <div className="mt-7 flex flex-wrap justify-end gap-3">
                <Button
                  label="Keep them"
                  look="outline"
                  className="min-h-11 px-5"
                  autoFocus
                  disabled={done !== null}
                  onClick={close}
                />
                <Button
                  label={
                    done === null
                      ? `Delete all ${count}`
                      : `Deleting ${Math.min(done + 1, count)} of ${count}…`
                  }
                  look="danger"
                  disabled={done !== null}
                  className="min-h-11 px-5"
                  onClick={async () => {
                    setDone(0);
                    await onDelete(setDone);
                    setDone(null);
                    close();
                  }}
                />
              </div>
            </>
          )}
        </Popup>
      )}
    </>
  );
}
