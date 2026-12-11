"use client";

import { useEffect, useRef } from "react";

/** Where the small plus marks sit, in percent of the screen. */
const PLUSES = [
  [8, 12],
  [22, 90],
  [92, 16],
  [88, 84],
  [95, 92],
  [52, 5],
];

/** Drifting smoke behind the signed-in pages, with a few faint guide marks. */
export function Backdrop() {
  const canvas = useRef<HTMLCanvasElement>(null);

  // The smoke is extra: without WebGL the page keeps its plain dark colour.
  useEffect(() => {
    let stop: (() => void) | undefined;
    let left = false;
    import("@/lib/smoke")
      .then(({ startSmoke }) => {
        const element = canvas.current;
        if (left || !element) return;
        stop = startSmoke(element);
        requestAnimationFrame(() => element.classList.add("opacity-100"));
      })
      .catch(() => {});
    return () => {
      left = true;
      stop?.();
    };
  }, []);

  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden text-chalk"
    >
      <canvas
        ref={canvas}
        className="size-full opacity-0 transition-opacity duration-1000"
      />
      <svg
        viewBox="0 0 100 100"
        className="absolute top-1/2 left-[56%] size-[84vmin] -translate-1/2 overflow-visible"
      >
        <circle
          cx="50"
          cy="50"
          r="50"
          fill="none"
          stroke="currentColor"
          strokeWidth="0.12"
          opacity="0.13"
        />
        <g fill="currentColor" opacity="0.4">
          <circle cx="85.4" cy="14.6" r="0.7" />
          <circle cx="14.6" cy="85.4" r="0.7" />
        </g>
      </svg>
      <div className="absolute inset-x-[4%] top-1/2 h-px bg-chalk/8">
        <span className="absolute -top-[3px] -left-[3px] size-[7px] rounded-full bg-chalk/35" />
        <span className="absolute -top-[3px] -right-[3px] size-[7px] rounded-full bg-chalk/35" />
      </div>
      {PLUSES.map(([x, y]) => (
        <span
          key={`${x}-${y}`}
          className="absolute size-3 -translate-1/2 opacity-30 before:absolute before:inset-x-0 before:top-1/2 before:h-px before:bg-chalk after:absolute after:inset-y-0 after:left-1/2 after:w-px after:bg-chalk"
          style={{ left: `${x}%`, top: `${y}%` }}
        />
      ))}
    </div>
  );
}
