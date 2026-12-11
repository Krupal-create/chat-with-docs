"use client";

import { useEffect, useState } from "react";
import { DocumentIcon } from "@/components/icons";

const QUESTION = "What is the rent for the flat?";
const QUOTE =
  "The rent for the flat is 950 dollars a month, paid on the 5th day of each month.";

const PROMISES = [
  "Every answer shows the page it came from.",
  "If your documents don’t say, you’re told so.",
  "Your files are visible only to you.",
];

/**
 * A short, made-up example of the app at work, beside the sign-up form:
 * a question, its answer, and the highlighted line on the page.
 */
export function Showcase({ playing }: { playing: boolean }) {
  // 0 nothing, 1 question, 2 typing, 3 answer, 4 page
  const [step, setStep] = useState(0);
  const [typed, setTyped] = useState(0);

  useEffect(() => {
    if (!playing) {
      setStep(0);
      setTyped(0);
      return;
    }
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setTyped(QUESTION.length);
      setStep(4);
      return;
    }
    const timers: ReturnType<typeof setTimeout>[] = [];
    const at = (ms: number, run: () => void) =>
      timers.push(setTimeout(run, ms));
    at(500, () => setStep(1));
    for (let letter = 1; letter <= QUESTION.length; letter++)
      at(600 + letter * 38, () => setTyped(letter));
    const asked = 600 + QUESTION.length * 38;
    at(asked + 250, () => setStep(2));
    at(asked + 1500, () => setStep(3));
    at(asked + 2200, () => setStep(4));
    return () => timers.forEach(clearTimeout);
  }, [playing]);

  return (
    <div
      aria-hidden
      className={`w-full max-w-lg transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${playing ? "" : "translate-y-6 opacity-0"}`}
    >
      <div className="rounded-3xl border border-edge/80 bg-night/75 p-5 shadow-2xl shadow-black/50 backdrop-blur-xl">
        <div className="flex min-h-12 justify-end">
          {step >= 1 && (
            <p className="arrive max-w-[85%] rounded-3xl bg-edge/70 px-5 py-3">
              {QUESTION.slice(0, typed)}
              {typed < QUESTION.length && (
                <span className="ml-0.5 inline-block h-[1.1em] w-0.5 translate-y-[0.2em] animate-pulse bg-chalk" />
              )}
            </p>
          )}
        </div>

        <div className="mt-4 min-h-[13.5rem]">
          {step === 2 && (
            <div className="arrive flex w-fit items-center gap-1.5 rounded-3xl bg-edge/50 px-5 py-4">
              {[0, 1, 2].map((dot) => (
                <span
                  key={dot}
                  className="typing-dot size-2 rounded-full bg-chalk"
                  style={{ animationDelay: `${dot * 0.16}s` }}
                />
              ))}
            </div>
          )}
          {step >= 3 && (
            <div className="arrive">
              <p className="text-lg leading-relaxed">
                The rent is 950 dollars a month, paid on the 5th of each month.
                <span className="ml-1.5 inline-grid size-6 translate-y-[-0.1em] place-items-center rounded-full bg-signal align-middle text-xs font-semibold text-white">
                  1
                </span>
              </p>
              <p className="mt-3 flex items-center gap-2 text-sm text-dusk">
                <DocumentIcon />
                lease-v2.pdf, page 1
              </p>
            </div>
          )}
          {step >= 4 && (
            <div className="arrive mt-4 rounded-xl bg-[#fbf8f1] px-5 py-4 font-serif text-[0.95rem] leading-relaxed text-[#2b2433] shadow-lg">
              <p className="text-[#8a8191]">1. Rent</p>
              <p className="mt-1">
                <span className="mark-line box-decoration-clone rounded-[3px] bg-linear-to-r from-[#ffd84a]/75 to-[#ffd84a]/75 bg-no-repeat px-0.5">
                  {QUOTE}
                </span>{" "}
                The fee for paying late is 75 dollars.
              </p>
            </div>
          )}
        </div>
      </div>

      <ul className="mt-7 space-y-3 [@media(max-height:780px)]:hidden">
        {PROMISES.map((promise) => (
          <li key={promise} className="flex items-center gap-3 text-chalk/90">
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-signal/20 text-signal-soft">
              <svg
                viewBox="0 0 16 16"
                className="size-3.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m3.5 8.5 3 3 6-7" />
              </svg>
            </span>
            {promise}
          </li>
        ))}
      </ul>
    </div>
  );
}
