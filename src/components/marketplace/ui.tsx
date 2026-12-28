/** Small shared pieces for the marketplace screens. */
import { useId, type ReactNode } from "react";

export const CARD =
  "rounded-xl border border-gray-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-800";
export const PRIMARY =
  "inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60";
export const SECONDARY =
  "inline-flex min-h-[44px] items-center justify-center rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700";
export const INPUT =
  "mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 dark:border-slate-600 dark:bg-slate-900 dark:text-white";
export const LABEL =
  "block text-sm font-medium text-gray-700 dark:text-slate-200";
export const MUTED = "text-sm text-gray-600 dark:text-slate-300";
export const HEADING = "text-lg font-semibold text-gray-900 dark:text-white";

export function PageHeading({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
        {title}
      </h1>
      <p className="mt-1 text-gray-600 dark:text-slate-300">{children}</p>
    </div>
  );
}

/** A failed read: what failed, and a way to try again. */
export function LoadError({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-amber-200 bg-white p-4 dark:border-amber-900 dark:bg-slate-800"
    >
      <p className="font-medium text-gray-900 dark:text-white">{title}</p>
      <p className={`mt-1 ${MUTED}`}>{message}</p>
      <button type="button" onClick={onRetry} className={`mt-3 ${SECONDARY}`}>
        Retry
      </button>
    </div>
  );
}

export function LoadingCards({ label }: { label: string }) {
  return (
    <div role="status">
      <span className="sr-only">{label}</span>
      <div className="grid animate-pulse grid-cols-1 gap-6 motion-reduce:animate-none md:grid-cols-2">
        {[1, 2].map((i) => (
          <div
            key={i}
            className="h-40 rounded-xl bg-gray-200 dark:bg-slate-700"
          />
        ))}
      </div>
    </div>
  );
}

export function EmptyCard({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className={CARD}>
      <p className="mb-1 font-medium text-gray-900 dark:text-white">{title}</p>
      <div className={MUTED}>{children}</div>
    </div>
  );
}

/** A labelled number input. Blank or negative text is treated as zero. */
export function NumberField({
  label,
  value,
  onChange,
  step = 1,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  step?: number;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        min={0}
        step={step}
        value={value}
        onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
        className={INPUT}
      />
    </div>
  );
}

export function Figures({ items }: { items: [label: string, value: string][] }) {
  return (
    <dl
      aria-live="polite"
      className="grid grid-cols-1 gap-4 rounded-lg bg-gray-50 p-4 dark:bg-slate-900 sm:grid-cols-3"
    >
      {items.map(([label, value]) => (
        <div key={label}>
          <dt className={MUTED}>{label}</dt>
          <dd className="text-xl font-bold tabular-nums text-gray-900 dark:text-white">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
