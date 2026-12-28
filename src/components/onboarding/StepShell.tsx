"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import type { LoadStatus } from "./useOnboardingStep";
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from "./step-styles";

export function StepHeading({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="mb-8 text-center">
      <h1 className="mb-2 text-3xl font-bold text-gray-900 dark:text-white">
        {title}
      </h1>
      <p className="mx-auto max-w-2xl text-gray-600 dark:text-slate-300">
        {children}
      </p>
    </div>
  );
}

/**
 * Hold the form back until saved answers are known. A form shown early starts
 * blank and then saves its blanks over what the user entered last time.
 */
export function StepGate({
  status,
  title,
  onRetry,
  children,
}: {
  status: LoadStatus;
  title: string;
  onRetry: () => void;
  children: () => ReactNode;
}) {
  if (status === "ready") return <>{children()}</>;
  return (
    <div className="py-12 text-center">
      <h1 className="mb-4 text-3xl font-bold text-gray-900 dark:text-white">
        {title}
      </h1>
      {status === "loading" ? (
        <p role="status" className="text-gray-600 dark:text-slate-300">
          Loading your saved answers...
        </p>
      ) : (
        <div role="alert">
          <p className="mb-4 text-gray-700 dark:text-slate-200">
            We couldn&apos;t load your saved answers.
          </p>
          <button type="button" onClick={onRetry} className={PRIMARY_BUTTON}>
            Try again
          </button>
        </div>
      )}
    </div>
  );
}

export function StepNav({
  back,
  nextLabel,
  onNext,
  saving,
  error,
}: {
  back: { href: string } | { onClick: () => void };
  nextLabel: string;
  onNext: () => void;
  saving: boolean;
  error?: string | null;
}) {
  return (
    <div className="mt-8">
      {error && (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {error}
        </p>
      )}
      <div className="flex justify-between gap-4">
        {"href" in back ? (
          <Link href={back.href} className={SECONDARY_BUTTON}>
            Back
          </Link>
        ) : (
          <button
            type="button"
            onClick={back.onClick}
            className={SECONDARY_BUTTON}
          >
            Back
          </button>
        )}
        <button
          type="button"
          onClick={onNext}
          disabled={saving}
          className={PRIMARY_BUTTON}
        >
          {saving ? "Saving..." : nextLabel}
        </button>
      </div>
    </div>
  );
}
