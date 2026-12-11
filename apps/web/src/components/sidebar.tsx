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
import { ChatIcon, DocumentIcon, SignOutIcon } from "@/components/icons";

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
  const menu = useRef<HTMLElement>(null);
  const showing = wide || open;

  useEffect(() => {
    if (wide || !open) return;
    menu.current?.querySelector<HTMLElement>("nav button")?.focus();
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
      {/* On a phone or tablet: the brand, and a button that opens the menu. */}
      <div className="sticky top-0 z-[60] flex h-16 items-center gap-3 border-b border-white/10 bg-night/60 px-3 backdrop-blur-xl lg:hidden">
        <button
          ref={opener}
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          aria-controls="menu"
          className={`group relative flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-2xl ring-1 transition-colors duration-300 focus-visible:outline-2 focus-visible:outline-signal ${open ? "bg-signal ring-signal" : "bg-white/5 ring-white/15 hover:bg-white/10"}`}
          onClick={() => onOpen(!open)}
        >
          {/* Three lines that fold into a cross. */}
          {[0, 1, 2].map((line) => (
            <span
              key={line}
              aria-hidden
              className={`absolute left-1/2 h-0.5 rounded-full bg-chalk transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                line === 0
                  ? open
                    ? "top-1/2 w-5 -translate-x-1/2 -translate-y-1/2 rotate-45"
                    : "top-[0.875rem] w-5 -translate-x-1/2"
                  : line === 1
                    ? open
                      ? "top-1/2 w-0 -translate-x-1/2 -translate-y-1/2 opacity-0"
                      : "top-1/2 w-3.5 -translate-x-[0.625rem] -translate-y-1/2"
                    : open
                      ? "top-1/2 w-5 -translate-x-1/2 -translate-y-1/2 -rotate-45"
                      : "bottom-[0.875rem] w-5 -translate-x-1/2"
              }`}
            />
          ))}
        </button>
        <Brand />
      </div>

      <div
        aria-hidden
        className={`fixed inset-x-0 top-16 bottom-0 z-40 bg-black/50 backdrop-blur-[3px] transition-opacity duration-300 lg:hidden ${open ? "" : "pointer-events-none opacity-0"}`}
        onClick={() => onOpen(false)}
      />

      <aside
        ref={menu}
        id="menu"
        aria-label="Menu"
        inert={!showing}
        className={`fixed top-16 bottom-0 left-0 z-50 flex w-[min(21rem,88vw)] flex-col rounded-tr-3xl border-r border-white/10 bg-night/80 px-4 pt-5 pb-5 shadow-2xl shadow-black/60 backdrop-blur-2xl transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none lg:sticky lg:top-0 lg:z-10 lg:h-svh lg:w-72 lg:shrink-0 lg:translate-x-0 lg:rounded-none lg:bg-night/45 lg:pt-4 lg:shadow-none ${open ? "menu-open translate-x-0" : "-translate-x-[calc(100%+2rem)]"}`}
      >
        <div className="hidden min-h-11 items-center px-2 pt-1 pb-8 lg:flex">
          <Brand className="leading-snug" />
        </div>
        <div className="menu-item">
          <SlidingNav view={view} onChange={onChange} />
        </div>
        <div
          ref={slot}
          className="menu-item mt-8 min-h-0 flex-1 overflow-y-auto"
        />
        <div className="menu-item mt-5">
          <div className="glass flex items-center gap-3 rounded-2xl p-3">
            <span
              aria-hidden
              className="grid size-10 shrink-0 place-items-center rounded-full bg-signal font-semibold text-white uppercase"
            >
              {email.slice(0, 1)}
            </span>
            <p className="min-w-0 flex-1 truncate text-sm" title={email}>
              <span className="block text-xs text-dusk">Signed in as</span>
              {email}
            </p>
          </div>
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
