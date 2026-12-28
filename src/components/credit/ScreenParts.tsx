/**
 * The page header, panel, fields and loading, error and empty states shared by
 * the credit screens. One place, so every screen announces its states and
 * labels its fields the same way.
 */

"use client";

import { useId, type ReactNode } from "react";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";

export const PANEL_CLASS =
  "rounded-xl border border-gray-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-800";

export const PRIMARY_BUTTON_CLASS =
  "inline-flex min-h-11 items-center justify-center rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60";

export const SECONDARY_BUTTON_CLASS =
  "inline-flex min-h-11 items-center justify-center rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700";

const FIELD_CLASS =
  "mt-1 min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 dark:border-slate-600 dark:bg-slate-800 dark:text-white";

export const HEADING_CLASS =
  "text-xl font-semibold text-gray-900 dark:text-white";
export const SUBHEADING_CLASS =
  "font-semibold text-gray-900 dark:text-white";
export const BODY_CLASS = "text-sm text-gray-600 dark:text-slate-300";

interface PageHeaderProps {
  title: string;
  children?: ReactNode;
  back?: { href: string; label: string };
}

export function PageHeader({ title, children, back }: PageHeaderProps) {
  return (
    <header className="mb-8">
      {back && (
        <Link
          href={back.href}
          className="mb-3 inline-flex min-h-11 items-center text-sm font-medium text-emerald-700 underline hover:text-emerald-800"
        >
          Back to {back.label}
        </Link>
      )}
      <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
        {title}
      </h1>
      {children && (
        <p className="mt-2 max-w-2xl text-gray-600 dark:text-slate-300">
          {children}
        </p>
      )}
    </header>
  );
}

export function LoadingPanel({ label }: { label: string }) {
  return (
    <div role="status" className={`${PANEL_CLASS} animate-pulse`}>
      <p className="text-gray-600 dark:text-slate-300">{label}</p>
    </div>
  );
}

interface ErrorPanelProps {
  message: string;
  onRetry?: () => void;
}

export function ErrorPanel({ message, onRetry }: ErrorPanelProps) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-red-200 bg-red-50 p-6 text-red-800"
    >
      <p>{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className={`mt-4 ${SECONDARY_BUTTON_CLASS}`}
        >
          Try again
        </button>
      )}
    </div>
  );
}

interface EmptyPanelProps {
  title: string;
  children: ReactNode;
  actions?: ReadonlyArray<{ href: string; label: string }>;
}

export function EmptyPanel({ title, children, actions = [] }: EmptyPanelProps) {
  return (
    <section className={PANEL_CLASS}>
      <h2 className={HEADING_CLASS}>{title}</h2>
      <p className="mt-2 max-w-2xl text-gray-600 dark:text-slate-300">
        {children}
      </p>
      {actions.length > 0 && (
        <div className="mt-5 flex flex-wrap gap-3">
          {actions.map((action, index) => (
            <Link
              key={action.href}
              href={action.href}
              className={
                index === 0 ? PRIMARY_BUTTON_CLASS : SECONDARY_BUTTON_CLASS
              }
            >
              {action.label}
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

interface FieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: "text" | "number" | "date";
  min?: number;
  max?: number;
  step?: string;
  hint?: string;
  required?: boolean;
  placeholder?: string;
}

/** A labelled input. Values stay strings, so an empty field is empty, not 0. */
export function Field({ label, hint, onChange, type = "text", ...rest }: FieldProps) {
  const id = useId();
  return (
    <div>
      <label
        htmlFor={id}
        className="block text-sm font-medium text-gray-700 dark:text-slate-200"
      >
        {label}
      </label>
      <input
        {...rest}
        id={id}
        type={type}
        inputMode={type === "number" ? "decimal" : undefined}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(event) => onChange(event.target.value)}
        className={FIELD_CLASS}
      />
      {hint && (
        <p
          id={`${id}-hint`}
          className="mt-1 text-xs text-gray-600 dark:text-slate-300"
        >
          {hint}
        </p>
      )}
    </div>
  );
}

interface ToolLink {
  href: string;
  icon: string;
  title: string;
  description: string;
}

export function ToolLinks({ tools }: { tools: ReadonlyArray<ToolLink> }) {
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {tools.map((tool) => (
        <li key={tool.href}>
          <Link
            href={tool.href}
            className={`flex h-full items-start gap-3 hover:border-emerald-600 ${PANEL_CLASS}`}
          >
            <Icon name={tool.icon} className="h-6 w-6 shrink-0 text-emerald-700" />
            <span>
              <span className={`block ${SUBHEADING_CLASS}`}>{tool.title}</span>
              <span className={`mt-1 block ${BODY_CLASS}`}>
                {tool.description}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Parses a typed amount. Null when it is empty, negative or not a number. */
export function parseAmount(value: string): number | null {
  if (value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export const formatDollars = (amount: number): string =>
  `$${Math.round(amount).toLocaleString("en-US")}`;
