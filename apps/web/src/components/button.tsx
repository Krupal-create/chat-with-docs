"use client";

import { useEffect, useRef, useState, type ButtonHTMLAttributes } from "react";

const SYMBOLS = "0123456789&#%@$?!<>{}[]()=+-*^;:";
const PER_LETTER = 35;

const symbol = () => SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)];

const STYLES = {
  solid:
    "rounded-full bg-signal text-white font-semibold enabled:hover:bg-white enabled:hover:text-signal focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-signal disabled:cursor-wait disabled:opacity-60",
  outline:
    "rounded-full border border-edge font-semibold text-chalk enabled:hover:border-white enabled:hover:bg-white enabled:hover:text-signal focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-signal disabled:opacity-60",
  link: "font-medium underline decoration-signal decoration-2 underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-signal",
};

/**
 * The app's button. On hover it turns from blue to white, and the label is
 * spelled out from scrambled symbols.
 */
export function Button({
  label,
  look = "solid",
  className = "",
  ...props
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  label: string;
  look?: keyof typeof STYLES;
}) {
  const [scrambled, setScrambled] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval>>(undefined);

  function stop() {
    clearInterval(timer.current);
    setScrambled(null);
  }

  // A changed label, such as "Please wait…", shows straight away.
  useEffect(() => stop, [label]);

  function scramble() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    clearInterval(timer.current);
    let known = 0;
    const show = () => {
      if (known >= label.length) return stop();
      const rest = Array.from(label.slice(known), (letter) =>
        letter === " " ? " " : symbol(),
      );
      setScrambled(label.slice(0, known) + rest.join(""));
      known++;
    };
    show();
    timer.current = setInterval(show, PER_LETTER);
  }

  return (
    <button
      className={`cursor-pointer transition-colors duration-250 ${STYLES[look]} ${className}`}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") scramble();
      }}
      {...props}
    >
      {/* The real label keeps its place, so the button never changes size. */}
      <span className="relative whitespace-nowrap">
        <span className={scrambled === null ? "" : "opacity-0"}>{label}</span>
        {scrambled !== null && (
          <span aria-hidden className="absolute top-0 left-0 whitespace-pre">
            {scrambled}
          </span>
        )}
      </span>
    </button>
  );
}
