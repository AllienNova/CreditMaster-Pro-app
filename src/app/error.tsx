"use client";

import { useEffect } from "react";
import Link from "next/link";

/**
 * Root error boundary. 116 of 204 pages had no boundary above them, so any
 * render error fell through to Next's bare default screen. Segment-level
 * error.tsx files still take precedence where they exist.
 */
export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Unhandled page error:", error);
  }, [error]);

  return (
    <div
      role="alert"
      className="min-h-[60vh] flex items-center justify-center p-4 bg-gray-50 dark:bg-slate-900"
    >
      <div className="max-w-md w-full rounded-xl bg-white dark:bg-slate-800 shadow-sm p-8 text-center">
        <h1 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">
          Something went wrong on this page
        </h1>
        <p className="text-gray-600 dark:text-slate-300 mb-6">
          Your data is safe — nothing was changed. Try again, or head back to
          your dashboard.
        </p>
        {error.digest && (
          <p className="text-xs text-gray-500 dark:text-slate-400 mb-6">
            Reference: <code>{error.digest}</code>
          </p>
        )}
        <div className="flex flex-col sm:flex-row justify-center gap-3">
          <button
            type="button"
            onClick={reset}
            className="min-h-[44px] px-4 py-2 text-sm font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
          >
            Try again
          </button>
          <Link
            href="/dashboard"
            className="min-h-[44px] inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-gray-700 dark:text-slate-200 bg-gray-100 dark:bg-slate-700 rounded-lg hover:bg-gray-200 dark:hover:bg-slate-600"
          >
            Go to dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
