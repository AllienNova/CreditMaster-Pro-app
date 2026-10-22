/**
 * Root loading UI: shown while a route without its own loading.tsx streams
 * in (52 pages had none, so navigation looked frozen).
 */
export default function RootLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-[50vh] flex items-center justify-center"
    >
      <span
        aria-hidden="true"
        className="h-8 w-8 rounded-full border-2 border-gray-300 border-t-emerald-600 animate-spin motion-reduce:animate-none dark:border-slate-600 dark:border-t-emerald-400"
      />
      <span className="sr-only">Loading…</span>
    </div>
  );
}
