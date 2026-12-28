"use client";

import type { ReactNode } from "react";

/** Pieces every admin page shares, so tables, filters and failures look alike. */

export const CARD =
  "bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700";
export const PRIMARY_BUTTON =
  "px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition disabled:opacity-50";
export const TEXT_LINK =
  "text-sm font-medium text-emerald-700 hover:underline dark:text-emerald-400";
export const CELL = "px-4 py-3 text-sm text-gray-900 dark:text-white";
export const MUTED = "text-gray-600 dark:text-slate-300";

const FIELD =
  "min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 dark:border-slate-600 dark:bg-slate-900 dark:text-white";
const PAGE_BUTTON =
  "min-h-11 rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-900 hover:bg-gray-50 disabled:opacity-50 dark:border-slate-600 dark:text-white dark:hover:bg-slate-700";

export function AdminHeader({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
          {title}
        </h1>
        {note && <p className={`mt-1 ${MUTED}`}>{note}</p>}
      </div>
      {children}
    </div>
  );
}

export function StatCard({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note?: string;
}) {
  return (
    <div className={`${CARD} p-4`}>
      <p className={`text-sm ${MUTED}`}>{label}</p>
      <p className="mt-1 text-xl font-bold tabular-nums text-gray-900 dark:text-white">
        {value}
      </p>
      {note && <p className={`mt-1 text-sm ${MUTED}`}>{note}</p>}
    </div>
  );
}

export function SelectField({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly (readonly [value: string, label: string])[];
}) {
  return (
    <label className={`block text-sm ${MUTED}`}>
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={`mt-1 text-base ${FIELD}`}
      >
        {options.map(([id, text]) => (
          <option key={id} value={id}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

export function InputField({
  label,
  value,
  onChange,
  type,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type: "search" | "date";
}) {
  return (
    <label className={`block text-sm ${MUTED}`}>
      {label}
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={`mt-1 text-base ${FIELD}`}
      />
    </label>
  );
}

/** Scrolls inside its own box on a phone; focusable so the keyboard can too. */
export function AdminTable({
  label,
  columns,
  children,
}: {
  label: string;
  columns: readonly string[];
  children: ReactNode;
}) {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className={`overflow-x-auto ${CARD}`}
    >
      <table className="w-full min-w-[40rem]">
        <thead className="bg-gray-50 dark:bg-slate-900">
          <tr>
            {columns.map((column) => (
              <th
                key={column}
                scope="col"
                className={`px-4 py-3 text-left text-sm font-medium ${MUTED}`}
              >
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
          {children}
        </tbody>
      </table>
    </div>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  return <p className={`${CARD} p-6 text-center ${MUTED}`}>{children}</p>;
}

export function LoadingNotice({ label }: { label: string }) {
  return (
    <p role="status" className={`${CARD} p-6 text-center ${MUTED}`}>
      {label}
    </p>
  );
}

export function LoadFailed({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div role="alert" className={`${CARD} p-6 text-center`}>
      <p className="text-gray-900 dark:text-white">{message}</p>
      <button type="button" onClick={onRetry} className={`mt-3 ${PRIMARY_BUTTON}`}>
        Try again
      </button>
    </div>
  );
}

export function Pager({
  page,
  totalPages,
  busy,
  onChange,
}: {
  page: number;
  totalPages: number;
  busy: boolean;
  onChange: (page: number) => void;
}) {
  if (totalPages <= 1) return null;
  return (
    <nav
      aria-label="Pages"
      className="mt-4 flex flex-wrap items-center justify-between gap-3"
    >
      <p className={`text-sm ${MUTED}`}>
        Page {page} of {totalPages}
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy || page <= 1}
          onClick={() => onChange(page - 1)}
          className={PAGE_BUTTON}
        >
          Previous
        </button>
        <button
          type="button"
          disabled={busy || page >= totalPages}
          onClick={() => onChange(page + 1)}
          className={PAGE_BUTTON}
        >
          Next
        </button>
      </div>
    </nav>
  );
}

const TONES = {
  good: "bg-emerald-100 text-emerald-800",
  info: "bg-blue-100 text-blue-800",
  warn: "bg-amber-100 text-amber-800",
  bad: "bg-red-100 text-red-800",
  plain: "bg-gray-100 text-gray-800 dark:bg-slate-700 dark:text-slate-100",
} as const;

export type Tone = keyof typeof TONES;

/** Underscored database values read as words. */
export const words = (value: string): string => value.replace(/[_-]/g, " ");

export function Badge({ value, tone }: { value: string; tone: Tone }) {
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full px-2 py-1 text-xs font-medium capitalize ${TONES[tone]}`}
    >
      {words(value)}
    </span>
  );
}

/** Stored times are UTC; saying so keeps two admins reading the same clock. */
export const formatUtc = (iso: string): string =>
  `${new Date(iso).toLocaleString("en-US", {
    timeZone: "UTC",
    dateStyle: "medium",
    timeStyle: "short",
  })} UTC`;

export const formatUtcDate = (iso: string): string =>
  new Date(iso).toLocaleDateString("en-US", {
    timeZone: "UTC",
    dateStyle: "medium",
  });

const BUREAU_NAMES: Record<string, string> = {
  equifax: "Equifax",
  experian: "Experian",
  transunion: "TransUnion",
};

export const bureauName = (id: string | null): string =>
  BUREAU_NAMES[id ?? ""] ?? "Bureau not recorded";
