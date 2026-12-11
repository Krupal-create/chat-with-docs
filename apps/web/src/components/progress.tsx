/** A turning circle, for waits of unknown length. */
export function Spinner({ className = "size-5" }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block shrink-0 animate-spin rounded-full border-2 border-signal/25 border-t-signal motion-reduce:animate-[spin_2s_linear_infinite] ${className}`}
    />
  );
}

/** A bar that fills up. `value` is from 0 to 1. */
export function ProgressBar({
  value,
  label,
  className = "",
  instant = false,
}: {
  value: number;
  label: string;
  className?: string;
  /** For a value that already changes smoothly, every frame. */
  instant?: boolean;
}) {
  const percent = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className={`h-1.5 w-full overflow-hidden rounded-full bg-edge ${className}`}
    >
      <div
        className={`h-full rounded-full bg-signal ${instant ? "" : "transition-[width] duration-300 ease-out"}`}
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

/** Fills the space it is in, with a spinner in the middle. */
export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" className="grid flex-1 place-items-center p-10">
      <Spinner className="size-10 border-3" />
      <span className="sr-only">{label}</span>
    </div>
  );
}
