"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";

/** A message over the page that has to be answered first. */
export function Popup({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  /** Gets a function that closes the popup smoothly. */
  children: (close: () => void) => ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  async function close() {
    const element = dialog.current;
    if (!element) return;
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      await element
        .animate([{}, { opacity: 0, transform: "scale(0.96)" }], {
          duration: 150,
          fill: "forwards",
        })
        .finished.catch(() => {});
    element.close();
    onClose();
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={heading}
      className="popup m-auto w-[min(28rem,calc(100vw-2.5rem))] rounded-3xl border border-edge bg-panel p-0 text-chalk backdrop:bg-black/55 backdrop:backdrop-blur-[2px]"
      onCancel={(event) => {
        event.preventDefault();
        void close();
      }}
      // A click on the dialog itself, not its contents, is on the backdrop.
      onClick={(event) => {
        if (event.target === dialog.current) void close();
      }}
    >
      <div className="p-7">
        <h2
          id={heading}
          className="font-display text-2xl font-semibold tracking-tight break-words"
        >
          {title}
        </h2>
        {children(() => void close())}
      </div>
    </dialog>
  );
}
