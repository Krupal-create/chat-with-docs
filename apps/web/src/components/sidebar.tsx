"use client";

import {
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type Ref,
} from "react";
import { Brand } from "@/components/brand";
import { ChatIcon, DocumentIcon, SignOutIcon } from "@/components/icons";

export type View = "chat" | "documents";

const ITEMS: { view: View; label: string; Icon: ComponentType }[] = [
  { view: "chat", label: "Chat", Icon: ChatIcon },
  { view: "documents", label: "Documents", Icon: DocumentIcon },
];

/** Down the left side of the screen, or along the top of a phone. */
export function Sidebar({
  view,
  onChange,
  email,
  onSignOut,
  slot,
}: {
  view: View | null;
  onChange: (view: View) => void;
  email: string;
  onSignOut: () => void;
  /** Where the chat puts its past chats. */
  slot: Ref<HTMLDivElement>;
}) {
  return (
    <aside className="sticky top-0 z-10 flex shrink-0 flex-wrap items-center gap-x-2 border-b border-edge bg-night px-3 py-2 lg:h-svh lg:w-72 lg:flex-col lg:flex-nowrap lg:items-stretch lg:border-r lg:border-b-0 lg:p-4">
      <div className="lg:px-2 lg:pt-2 lg:pb-7">
        <Brand nameClass="max-lg:sr-only" />
      </div>
      <SlidingNav view={view} onChange={onChange} />
      <div
        ref={slot}
        className="max-lg:order-last max-h-[40svh] basis-full overflow-y-auto lg:mt-6 lg:max-h-none lg:min-h-0 lg:flex-1 lg:basis-0"
      />
      <div className="ml-auto lg:ml-0 lg:border-t lg:border-edge lg:pt-3">
        <p className="truncate px-3 pb-1 text-sm text-dusk max-lg:hidden">
          {email}
        </p>
        <button
          aria-label="Sign out"
          className="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-3 font-medium text-dusk transition-colors duration-200 hover:bg-alarm/10 hover:text-alarm focus-visible:outline-2 focus-visible:outline-signal"
          onClick={onSignOut}
        >
          <SignOutIcon />
          <span className="max-lg:hidden">Sign out</span>
        </button>
      </div>
    </aside>
  );
}

type Place = { x: number; y: number; width: number; height: number };

const placeOf = (element: HTMLElement): Place => ({
  x: element.offsetLeft,
  y: element.offsetTop,
  width: element.offsetWidth,
  height: element.offsetHeight,
});

const styleOf = (place: Place | null) =>
  place
    ? {
        transform: `translate(${place.x}px, ${place.y}px)`,
        width: place.width,
        height: place.height,
      }
    : { opacity: 0 };

const SLIDE =
  "pointer-events-none absolute top-0 left-0 rounded-xl duration-400 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none";

/** A menu whose highlights slide to the open item, and the pointed-at one. */
function SlidingNav({
  view,
  onChange,
}: {
  view: View | null;
  onChange: (view: View) => void;
}) {
  const nav = useRef<HTMLElement>(null);
  const [open, setOpen] = useState<Place | null>(null);
  const [hover, setHover] = useState<Place | null>(null);
  const [hovering, setHovering] = useState(false);
  // The first time, the highlight appears in place instead of sliding in.
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    const element = nav.current;
    if (!element) return;
    const measure = () => {
      const item = element.querySelector<HTMLElement>("[aria-current]");
      setOpen(item && placeOf(item));
    };
    measure();
    const frame = requestAnimationFrame(() => {
      if (view) setSettled(true);
    });
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [view]);

  return (
    <nav
      ref={nav}
      aria-label="Main"
      className="relative flex gap-1 lg:flex-col"
      onPointerLeave={() => setHovering(false)}
    >
      <span
        aria-hidden
        className={`${SLIDE} bg-edge/60 ${hover ? "transition-all" : ""} ${hovering ? "" : "opacity-0"}`}
        style={styleOf(hover)}
      />
      <span
        aria-hidden
        className={`${SLIDE} bg-signal ${settled ? "transition-all" : ""}`}
        style={styleOf(open)}
      />
      {ITEMS.map(({ view: name, label, Icon }) => (
        <button
          key={name}
          aria-current={view === name ? "page" : undefined}
          className="relative flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-2.5 font-medium text-dusk transition-colors duration-300 lg:gap-3 lg:px-3 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal aria-[current]:text-white lg:min-h-12"
          onPointerEnter={(event) => {
            if (event.pointerType !== "mouse") return;
            setHover(placeOf(event.currentTarget));
            setHovering(true);
          }}
          onClick={() => onChange(name)}
        >
          <Icon />
          {label}
        </button>
      ))}
    </nav>
  );
}
