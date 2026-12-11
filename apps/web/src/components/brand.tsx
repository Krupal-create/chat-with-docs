/** The speech bubble, drawn from the logo picture. */
export const BUBBLE =
  "M0 19A19 19 0 0 1 19 0H81A19 19 0 0 1 100 19V63A19 19 0 0 1 81 82H21L5 96.4A3 3 0 0 1 0 94.2Z";

/** The logo: a blue speech bubble with two white lines of text. */
export function Logo({
  className = "",
  body = "var(--color-signal)",
  lines = "#fff",
}: {
  className?: string;
  body?: string;
  lines?: string;
}) {
  return (
    <svg aria-hidden viewBox="0 -1 100 100" className={className}>
      <path d={BUBBLE} fill={body} />
      <rect x="19" y="19" width="63" height="11" rx="5.5" fill={lines} />
      <rect x="19" y="39" width="31.5" height="11" rx="5.5" fill={lines} />
    </svg>
  );
}

/** The logo and the app's name, with "Documents" in the brand blue. */
export function Brand({ className = "" }: { className?: string }) {
  return (
    <span
      data-brand
      className={`inline-flex min-w-0 items-center gap-[0.5em] font-semibold tracking-tight ${className}`}
    >
      <Logo className="size-[1.5em] shrink-0" />
      <span className="truncate">
        Chat with your <span className="text-signal">Documents</span>
      </span>
    </span>
  );
}
