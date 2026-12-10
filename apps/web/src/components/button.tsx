"use client";

import { useEffect, useRef, useState, type ButtonHTMLAttributes } from "react";

const SYMBOLS = "0123456789&#%@$?!<>{}[]()=+-*^;:";
const PER_LETTER = 35;

const symbol = () => SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)];

const PILL =
  "rounded-full font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-signal disabled:opacity-60";

const STYLES = {
  /** Only for "Create account": turns white, and spells its label out. */
  signature: `${PILL} bg-signal text-white enabled:hover:bg-white enabled:hover:text-signal disabled:cursor-wait`,
  solid: `${PILL} bg-signal text-white enabled:hover:bg-signal-deep disabled:cursor-wait`,
  outline: `${PILL} border border-edge text-chalk enabled:hover:border-dusk enabled:hover:bg-edge/60`,
  danger: `${PILL} bg-danger text-white enabled:hover:bg-danger-deep disabled:cursor-wait`,
  dangerOutline: `${PILL} border border-edge text-chalk enabled:hover:border-alarm enabled:hover:bg-alarm/10 enabled:hover:text-alarm`,
  link: "font-medium underline decoration-signal decoration-2 underline-offset-4 hover:text-signal-soft hover:decoration-signal-soft focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-signal",
};

/** The app's button. */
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
        if (look === "signature" && event.pointerType === "mouse") scramble();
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
