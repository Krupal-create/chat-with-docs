"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/button";
import { Spinner } from "@/components/progress";
import { fetchFile, fileLink, type Source } from "@/lib/api";
import { findWords } from "@/lib/find-words";

type Box = { left: number; top: number; width: number; height: number };
type PdfJs = typeof import("pdfjs-dist");

/** Shows the page an answer came from, with the quoted words highlighted. */
export function PdfViewer({
  token,
  source,
  onClose,
}: {
  token: string;
  source: Source;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const pdfjs = useRef<PdfJs | null>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(source.page ?? 1);
  const [width, setWidth] = useState(0);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [drawing, setDrawing] = useState(true);
  const [error, setError] = useState("");
  const [missed, setMissed] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  // Fits the page to the space available.
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      setWidth(Math.min(element.clientWidth - 32, 900)),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let gone = false;
    let task: { destroy(): Promise<void> } | undefined;
    (async () => {
      let data: ArrayBuffer;
      try {
        data = await fetchFile(token, source.documentId);
      } catch (reason) {
        if (!gone) setError((reason as Error).message);
        return;
      }
      try {
        const library = await import("pdfjs-dist");
        library.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        pdfjs.current = library;
        const loading = library.getDocument({ data: new Uint8Array(data) });
        task = loading;
        const loaded = await loading.promise;
        if (!gone) setDoc(loaded);
      } catch {
        if (!gone) setError("This file can’t be shown here.");
      }
    })();
    return () => {
      gone = true;
      void task?.destroy();
    };
  }, [token, source.documentId]);

  useEffect(() => {
    const library = pdfjs.current;
    const target = canvas.current;
    if (!doc || !library || !target || width <= 0) return;
    let gone = false;
    let render: { cancel(): void } | undefined;
    setDrawing(true);
    (async () => {
      try {
        const sheet = await doc.getPage(page);
        const scale = width / sheet.getViewport({ scale: 1 }).width;
        const view = sheet.getViewport({ scale });
        const sharp = Math.min(window.devicePixelRatio || 1, 2);
        target.width = Math.floor(view.width * sharp);
        target.height = Math.floor(view.height * sharp);
        target.style.width = `${view.width}px`;
        target.style.height = `${view.height}px`;
        const task = sheet.render({
          canvas: target,
          canvasContext: target.getContext("2d")!,
          viewport: view,
          transform: sharp === 1 ? undefined : [sharp, 0, 0, sharp, 0, 0],
        });
        render = task;
        await task.promise;
        if (gone) return;

        let found: Box[] = [];
        if (page === source.page) {
          const { items } = await sheet.getTextContent();
          const pieces = items.filter((item) => "str" in item);
          found = findWords(
            pieces.map((piece) => piece.str),
            source.quote,
          ).map(({ item, start, end }) => {
            const piece = pieces[item]!;
            const m = library.Util.transform(
              view.transform,
              piece.transform,
            ) as number[];
            const height = Math.hypot(m[2]!, m[3]!);
            const across = piece.width * scale;
            const share = across / Math.max(1, piece.str.length);
            return {
              left: m[4]! + share * start - 2,
              top: m[5]! - height * 0.95,
              width: share * (end - start) + 4,
              height: height * 1.25,
            };
          });
          setMissed(found.length === 0);
        }
        if (gone) return;
        setBoxes(found);
        setDrawing(false);
        // Bring the first highlighted line into view.
        const first = found[0];
        if (first && scroller.current)
          scroller.current.scrollTo({
            top: Math.max(0, first.top - 120),
            behavior: "smooth",
          });
      } catch {
        if (!gone) setError("This page can’t be shown.");
      }
    })();
    return () => {
      gone = true;
      render?.cancel();
    };
  }, [doc, page, width, source.page, source.quote]);

  async function close() {
    const element = dialog.current;
    if (!element) return;
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      await element
        .animate([{}, { opacity: 0, transform: "scale(0.97)" }], {
          duration: 150,
          fill: "forwards",
        })
        .finished.catch(() => {});
    element.close();
    onClose();
  }

  async function openOriginal() {
    const tab = window.open("about:blank", "_blank");
    if (tab) tab.opener = null;
    try {
      const link = await fileLink(token, source.documentId);
      if (tab) tab.location.href = `${link}#page=${page}`;
    } catch {
      tab?.close();
    }
  }

  const pages = doc?.numPages ?? 0;

  return (
    <dialog
      ref={dialog}
      aria-label={`${source.title}, page ${page}`}
      className="popup m-auto flex h-svh max-h-none w-screen max-w-none flex-col overflow-hidden bg-panel p-0 text-chalk backdrop:bg-black/70 backdrop:backdrop-blur-[2px] open:flex sm:h-[min(92svh,1100px)] sm:w-[min(960px,calc(100vw-2rem))] sm:rounded-3xl sm:border sm:border-edge"
      onCancel={(event) => {
        event.preventDefault();
        void close();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) void close();
      }}
    >
      <header className="flex items-start gap-4 border-b border-edge px-5 py-4 sm:px-6">
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold">{source.title}</h2>
          <p className="mt-1 line-clamp-2 text-sm text-dusk">
            {missed
              ? "The quoted words couldn’t be marked on this page: "
              : "Highlighted: "}
            “{source.quote}”
          </p>
        </div>
        <Button
          label="Close"
          look="outline"
          className="min-h-11 shrink-0 px-5"
          onClick={() => void close()}
        />
      </header>

      <div
        ref={scroller}
        className="relative min-h-0 flex-1 overflow-auto bg-night/60 p-4"
      >
        {error ? (
          <p role="alert" className="p-6 text-alarm">
            {error}
          </p>
        ) : (
          <>
            {/* The page shows only once it is drawn: no blank sheet first. */}
            <div
              className={`relative mx-auto w-fit shadow-2xl shadow-black/40 transition-opacity duration-300 ${drawing ? "opacity-0" : ""}`}
            >
              <canvas ref={canvas} className="block rounded-sm bg-white" />
              {boxes.map((box, index) => (
                <span
                  key={index}
                  aria-hidden
                  className="mark-in pointer-events-none absolute rounded-[3px] bg-[#ffd84a]/60 mix-blend-multiply"
                  style={{ ...box, animationDelay: `${index * 60}ms` }}
                />
              ))}
            </div>
            {drawing && (
              <div
                role="status"
                className="absolute inset-0 grid place-items-center"
              >
                <Spinner className="size-10 border-3" />
                <span className="sr-only">Loading the page</span>
              </div>
            )}
          </>
        )}
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-edge px-5 py-3 sm:px-6">
        <div className="flex items-center gap-2">
          <Button
            label="Previous"
            look="outline"
            className="min-h-11 px-4"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          />
          <span className="px-1 text-sm text-dusk tabular-nums">
            Page {page}
            {pages ? ` of ${pages}` : ""}
          </span>
          <Button
            label="Next"
            look="outline"
            className="min-h-11 px-4"
            disabled={!pages || page >= pages}
            onClick={() => setPage(page + 1)}
          />
        </div>
        <div className="flex items-center gap-3">
          {source.page && page !== source.page && (
            <Button
              label={`Back to page ${source.page}`}
              look="link"
              className="min-h-11 text-sm"
              onClick={() => setPage(source.page!)}
            />
          )}
          <Button
            label="Open original"
            look="link"
            className="min-h-11 text-sm"
            onClick={openOriginal}
          />
        </div>
      </footer>
    </dialog>
  );
}
