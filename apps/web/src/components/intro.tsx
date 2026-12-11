"use client";

import { useEffect, useRef, useState } from "react";
import { Logo } from "@/components/brand";

const NAME = "Chat with your ";
const BLUE = "Documents";
const SETTLE = "cubic-bezier(0.22, 1, 0.36, 1)";

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const nextFrame = () =>
  new Promise((done) => requestAnimationFrame(() => done(null)));

/** The brand that is on screen once the page has loaded. */
function findTarget(): HTMLElement | null {
  for (const element of document.querySelectorAll<HTMLElement>(
    "[data-brand]",
  )) {
    const box = element.getBoundingClientRect();
    if (
      box.width > 0 &&
      box.left >= 0 &&
      box.top >= 0 &&
      box.right <= innerWidth
    )
      return element;
  }
  return null;
}

/**
 * When the page opens, a dot grows into the logo and the name spells itself
 * out. When the page is ready, the logo slides into its place at the top left.
 */
export function Intro({ ready }: { ready: boolean }) {
  const [done, setDone] = useState(false);
  const cover = useRef<HTMLDivElement>(null);
  const brand = useRef<HTMLSpanElement>(null);
  const disc = useRef<HTMLSpanElement>(null);
  const ring = useRef<HTMLSpanElement>(null);
  const white = useRef<HTMLSpanElement>(null);
  const blue = useRef<HTMLSpanElement>(null);
  const words = useRef<HTMLSpanElement>(null);
  const isReady = useRef(ready);
  const onReady = useRef<(() => void) | null>(null);

  useEffect(() => {
    isReady.current = ready;
    if (ready) onReady.current?.();
  }, [ready]);

  useEffect(() => {
    const finish = () => {
      delete document.documentElement.dataset.intro;
      setDone(true);
    };
    const parts = [cover, brand, disc, ring, white, blue, words].map(
      (part) => part.current,
    );
    if (
      parts.some((part) => !part) ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      if (isReady.current) finish();
      else onReady.current = finish;
      return;
    }
    const [box, logo, dot, circle, light, dark, name] = parts as [
      HTMLElement,
      HTMLElement,
      HTMLElement,
      HTMLElement,
      HTMLElement,
      HTMLElement,
      HTMLElement,
    ];
    let gone = false;

    (async () => {
      const play = (
        element: Element,
        frames: Keyframe[],
        options: KeyframeAnimationOptions,
      ) => element.animate(frames, { fill: "forwards", ...options }).finished;

      // The name is as wide as the screen allows, up to three times its size.
      const full = name.scrollWidth;
      const scale = Math.max(
        1.5,
        Math.min(3, (innerWidth * 0.78) / (logo.offsetWidth + full)),
      );
      logo.style.transform = `scale(${scale})`;
      logo.style.opacity = "1";

      // A dot, then a blue circle with the bubble inside.
      await play(
        dot,
        [{ transform: "scale(0)" }, { transform: "scale(0.14)" }],
        {
          duration: 260,
          easing: SETTLE,
        },
      );
      await wait(120);
      void play(
        dot,
        [{ transform: "scale(0.14)" }, { transform: "scale(1)" }],
        {
          duration: 520,
          easing: "cubic-bezier(0.34, 1.4, 0.64, 1)",
        },
      );
      await wait(160);
      await play(
        light,
        [
          { transform: "scale(0) rotate(-40deg)", opacity: 0 },
          { transform: "scale(1) rotate(0)", opacity: 1 },
        ],
        { duration: 420, easing: SETTLE },
      );
      await wait(180);

      // The circle empties into a ring, and the bubble turns blue.
      void play(dot, [{ opacity: 1 }, { opacity: 0 }], { duration: 320 });
      void play(circle, [{ opacity: 0 }, { opacity: 1 }], { duration: 320 });
      void play(light, [{ opacity: 1 }, { opacity: 0 }], { duration: 320 });
      await play(dark, [{ opacity: 0 }, { opacity: 1 }], { duration: 320 });
      void play(
        circle,
        [
          { opacity: 1, transform: "scale(1)" },
          { opacity: 0, transform: "scale(1.35)" },
        ],
        { duration: 420, easing: "ease-out" },
      );

      // The name spells itself out, pushing the bubble to the left.
      void play(name, [{ width: "0px" }, { width: `${full}px` }], {
        duration: 620,
        easing: SETTLE,
      });
      const letters = Array.from(name.querySelectorAll("[data-letter]"));
      letters.forEach((letter, index) =>
        letter.animate(
          [
            {
              opacity: 0,
              transform: "translateX(-0.35em)",
              filter: "blur(4px)",
            },
            { opacity: 1, transform: "none", filter: "blur(0)" },
          ],
          {
            duration: 360,
            delay: 80 + index * 24,
            easing: SETTLE,
            fill: "backwards",
          },
        ),
      );
      await wait(80 + letters.length * 24 + 420);

      if (!isReady.current)
        await new Promise<void>((resolve) => (onReady.current = resolve));
      if (gone) return;
      await nextFrame();
      await nextFrame();

      // Slides into the brand's place on the page.
      const target = findTarget();
      void play(box, [{ opacity: 1 }, { opacity: 0 }], {
        duration: 520,
        delay: 120,
        easing: "ease",
      });
      if (target) {
        const from = logo.getBoundingClientRect();
        const to = target.getBoundingClientRect();
        const x = to.left + to.width / 2 - (from.left + from.width / 2);
        const y = to.top + to.height / 2 - (from.top + from.height / 2);
        const size = (scale * to.width) / from.width;
        await play(
          logo,
          [
            { transform: `scale(${scale})` },
            { transform: `translate(${x}px, ${y}px) scale(${size})` },
          ],
          { duration: 700, easing: "cubic-bezier(0.65, 0, 0.35, 1)" },
        );
      } else {
        await play(logo, [{ opacity: 1 }, { opacity: 0 }], { duration: 400 });
      }
      if (!gone) finish();
    })();

    return () => {
      gone = true;
    };
  }, []);

  if (done) return null;

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[100]">
      <div ref={cover} className="absolute inset-0 bg-night" />
      <div className="absolute inset-0 grid place-items-center">
        <span
          ref={brand}
          className="flex items-center text-base font-semibold tracking-tight whitespace-nowrap opacity-0"
        >
          <span className="relative size-[1.5em] shrink-0">
            <span
              ref={disc}
              className="absolute -inset-[0.7em] rounded-full bg-signal"
              style={{ transform: "scale(0)" }}
            />
            <span
              ref={ring}
              className="absolute -inset-[0.7em] rounded-full border-[0.07em] border-chalk/80 opacity-0"
            />
            <span
              ref={white}
              className="absolute inset-0"
              style={{ transform: "scale(0)" }}
            >
              <Logo
                className="size-full"
                body="#fff"
                lines="var(--color-signal)"
              />
            </span>
            <span ref={blue} className="absolute inset-0 opacity-0">
              <Logo className="size-full" />
            </span>
          </span>
          <span ref={words} className="block w-0 overflow-hidden">
            <span className="inline-block pl-[0.5em]">
              {[...NAME].map((letter, index) => (
                <span key={index} data-letter className="inline-block">
                  {letter === " " ? " " : letter}
                </span>
              ))}
              {[...BLUE].map((letter, index) => (
                <span
                  key={`b${index}`}
                  data-letter
                  className="inline-block text-signal"
                >
                  {letter}
                </span>
              ))}
            </span>
          </span>
        </span>
      </div>
    </div>
  );
}
