"use client";

/**
 * The three states every money screen needs besides success: loading, a failed
 * load with a retry, and "there is nothing here yet". A failed load is never
 * drawn as an empty one: "no accounts" and "we could not reach your accounts"
 * lead a person to different actions.
 */

import type { ReactNode } from "react";

const CARD = "bg-white dark:bg-slate-800 rounded-xl shadow p-6";

export const ACTION_CLASS =
  "inline-block px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors";

export function formatUsd(amount: number, fractionDigits = 0): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(amount);
}

export function LoadingPanel({ label }: { label: string }) {
  return (
    <div className={CARD} role="status">
      <span className="sr-only">{label}</span>
      <div className="animate-pulse space-y-4" aria-hidden="true">
        <div className="h-6 bg-gray-200 dark:bg-slate-700 rounded w-1/3" />
        <div className="h-24 bg-gray-200 dark:bg-slate-700 rounded" />
        <div className="h-4 bg-gray-200 dark:bg-slate-700 rounded w-1/2" />
      </div>
    </div>
  );
}

export function LoadError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className={CARD} role="alert">
      <p className="text-gray-900 dark:text-white mb-4">{message}</p>
      <button type="button" onClick={onRetry} className={ACTION_CLASS}>
        Try again
      </button>
    </div>
  );
}

export function EmptyPanel({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className={`${CARD} text-center`}>
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
        {title}
      </h2>
      {children}
    </div>
  );
}
