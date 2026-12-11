/** The app's name, with "Documents" in the brand blue. */
export function Brand({ className = "" }: { className?: string }) {
  return (
    <span className={`font-semibold tracking-tight ${className}`}>
      Chat with your <span className="text-signal">Documents</span>
    </span>
  );
}
