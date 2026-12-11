"use client";

import {
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type Ref,
  useSyncExternalStore,
} from "react";
import { Brand } from "@/components/brand";
import {
  ChatIcon,
  CloseIcon,
  DocumentIcon,
  MenuIcon,
  SignOutIcon,
} from "@/components/icons";

export type View = "chat" | "documents";

const ITEMS: { view: View; label: string; Icon: ComponentType }[] = [
  { view: "chat", label: "Chat", Icon: ChatIcon },
  { view: "documents", label: "Documents", Icon: DocumentIcon },
];

function useWide() {
  return useSyncExternalStore(
    (change) => {
      const query = matchMedia(WIDE);
      query.addEventListener("change", change);
      return () => query.removeEventListener("change", change);
    },
    () => matchMedia(WIDE).matches,
    () => true,
  );
}

const WIDE = "(min-width: 1024px)";

/** Down the left side of the screen. On smaller screens it slides in. */
export function Sidebar({
  view,
  onChange,
  email,
  onSignOut,
  slot,
  open,
  onOpen,
}: {
  view: View | null;
  onChange: (view: View) => void;
  email: string;
  onSignOut: () => void;
  /** Where the chat puts its past chats. */
  slot: Ref<HTMLDivElement>;
  /** Whether the menu is showing on a small screen. */
  open: boolean;
  onOpen: (open: boolean) => void;
}) {
  const wide = useWide();
  const opener = useRef<HTMLButtonElement>(null);
  const closer = useRef<HTMLButtonElement>(null);
  const showing = wide || open;

  useEffect(() => {
    if (wide || !open) return;
    closer.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      opener.current?.focus();
    };
  }, [wide, open, onOpen]);

  return (
    <>
      <div className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-edge/70 bg-night/70 px-3 backdrop-blur-md lg:hidden">
        <button
          ref={opener}
          aria-label="Open menu"
          aria-expanded={open}
          aria-controls="menu"
          className="flex size-11 cursor-pointer items-center justify-center rounded-xl text-chalk transition-colors hover:bg-edge/60 focus-visible:outline-2 focus-visible:outline-signal"
          onClick={() => onOpen(true)}
        >
          <MenuIcon />
        </button>
        <Brand className="truncate" />
      </div>

      <div
        aria-hidden
        className={`fixed inset-0 z-40 bg-black/55 backdrop-blur-[2px] transition-opacity duration-300 lg:hidden ${open ? "" : "pointer-events-none opacity-0"}`}
        onClick={() => onOpen(false)}
      />

      <aside
        id="menu"
        aria-label="Menu"
        inert={!showing}
        className={`fixed inset-y-0 left-0 z-50 flex w-[min(20rem,86vw)] flex-col border-r border-edge/70 bg-night/95 px-4 pt-4 pb-5 backdrop-blur-md lg:bg-night/45 transition-transform duration-400 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none lg:sticky lg:top-0 lg:z-10 lg:h-svh lg:w-72 lg:shrink-0 lg:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}
      >
        <div className="flex min-h-11 items-center justify-between gap-2 px-2 pt-1 pb-8">
          <Brand className="leading-snug" />
          <button
            ref={closer}
            aria-label="Close menu"
            className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-dusk transition-colors hover:bg-edge/60 hover:text-white focus-visible:outline-2 focus-visible:outline-signal lg:hidden"
            onClick={() => onOpen(false)}
          >
            <CloseIcon />
          </button>
        </div>
        <SlidingNav view={view} onChange={onChange} />
        <div ref={slot} className="mt-8 min-h-0 flex-1 overflow-y-auto" />
        <div className="mt-5 border-t border-edge pt-5">
          <p className="truncate px-3 text-sm text-dusk" title={email}>
            {email}
          </p>
          <button
            className="mt-3 flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-3 font-medium text-dusk transition-colors duration-200 hover:bg-alarm/10 hover:text-alarm focus-visible:outline-2 focus-visible:outline-signal"
            onClick={onSignOut}
          >
            <SignOutIcon />
            Sign out
          </button>
        </div>
      </aside>
    </>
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
      className="relative flex flex-col gap-2"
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
          className="relative flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 font-medium text-dusk transition-colors duration-300 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal aria-[current]:text-white"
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
