/** The reader's saved goodwill letters, from GET /api/credit-repair/goodwill. */

"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  BODY_CLASS,
  ErrorPanel,
  HEADING_CLASS,
  LoadingPanel,
  PageHeader,
  PANEL_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/components/credit/ScreenParts";
import { CheckList } from "@/components/credit/CheckList";
import {
  computeStats,
  formatDate,
  mapGoodwillLetter,
  type GoodwillLetterView,
  type LetterDisplayStatus,
  type WebGoodwillLetter,
} from "./goodwill-data";

const FILTERS: ReadonlyArray<{
  value: "all" | LetterDisplayStatus;
  label: string;
}> = [
  { value: "all", label: "All" },
  { value: "draft", label: "Draft" },
  { value: "sent", label: "Sent" },
  { value: "response_received", label: "Answered" },
  { value: "successful", label: "Successful" },
  { value: "unsuccessful", label: "Unsuccessful" },
];

const TIPS = [
  "Write only what is true.",
  "Ask politely. The creditor does not have to agree.",
  "Bring the account up to date first if you can.",
  "Keep a copy of what you send.",
];

const DEFAULT_ERROR = "Failed to load goodwill letters";

async function fetchLetters(): Promise<GoodwillLetterView[]> {
  const response = await fetch("/api/credit-repair/goodwill");
  const body = (await response.json()) as {
    success?: boolean;
    error?: string;
    data?: { letters?: WebGoodwillLetter[] };
  };
  if (!body.success) throw new Error(body.error || DEFAULT_ERROR);
  return (body.data?.letters ?? []).map(mapGoodwillLetter);
}

function Stats({ letters }: { letters: GoodwillLetterView[] }) {
  const stats = computeStats(letters);
  const figures = [
    { label: "Letters", value: String(stats.total) },
    { label: "Sent", value: String(stats.sent) },
    { label: "Removed", value: String(stats.successful) },
    ...(stats.sent > 0
      ? [{ label: "Removed, of letters sent", value: `${stats.successRate}%` }]
      : []),
  ];
  return (
    <dl className={`grid grid-cols-2 gap-4 md:grid-cols-4 ${PANEL_CLASS}`}>
      {figures.map((figure) => (
        <div key={figure.label}>
          <dt className={BODY_CLASS}>{figure.label}</dt>
          <dd className="text-2xl font-bold text-gray-900 dark:text-white">
            {figure.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function LetterRow({ letter }: { letter: GoodwillLetterView }) {
  return (
    <li className="py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h3 className="font-semibold text-gray-900 dark:text-white">
          {letter.creditorName || "Creditor not named"}
        </h3>
        <span className="rounded-full border border-gray-300 px-2 py-0.5 text-xs font-medium text-gray-700 dark:border-slate-600 dark:text-slate-200">
          {letter.status.replace("_", " ")}
        </span>
      </div>
      {letter.reason && <p className={BODY_CLASS}>{letter.reason}</p>}
      <div className={`mt-1 flex flex-wrap gap-x-4 ${BODY_CLASS}`}>
        {letter.accountNumber && <p>Account: {letter.accountNumber}</p>}
        {letter.createdAt && <p>Written {formatDate(letter.createdAt)}</p>}
        {letter.sentDate && <p>Sent {formatDate(letter.sentDate)}</p>}
      </div>
    </li>
  );
}

function Letters({ letters }: { letters: GoodwillLetterView[] }) {
  const [filter, setFilter] = useState<"all" | LetterDisplayStatus>("all");
  const shown = letters.filter((l) => filter === "all" || l.status === filter);
  return (
    <section className={PANEL_CLASS}>
      <h2 className={HEADING_CLASS}>
        {shown.length > 0 ? "Your letters" : "No Letters Found"}
      </h2>
      {letters.length > 0 && (
        <div role="group" aria-label="Filter letters" className="mt-4 flex flex-wrap gap-2">
          {FILTERS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
              className={
                filter === value ? PRIMARY_BUTTON_CLASS : SECONDARY_BUTTON_CLASS
              }
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {shown.length > 0 ? (
        <ul className="mt-2 divide-y divide-gray-200 dark:divide-slate-700">
          {shown.map((letter) => (
            <LetterRow key={letter.id} letter={letter} />
          ))}
        </ul>
      ) : (
        <p className={`mt-3 ${BODY_CLASS}`}>
          {letters.length > 0
            ? "No letter has this status."
            : "Letters you write will be listed here."}
        </p>
      )}
    </section>
  );
}

export default function GoodwillLettersPage() {
  const [letters, setLetters] = useState<GoodwillLetterView[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    setLetters(null);
    try {
      setLetters(await fetchLetters());
    } catch (err) {
      setError(err instanceof Error ? err.message : "An error occurred");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader title="Goodwill letters">
        Letters asking a creditor to remove a late payment as a courtesy.
      </PageHeader>
      <Link href="/credit-repair/goodwill" className={`mb-6 ${PRIMARY_BUTTON_CLASS}`}>
        Write a letter
      </Link>
      <div className="space-y-6">
        {error && (
          <div data-testid="goodwill-error">
            <ErrorPanel message={error} onRetry={load} />
          </div>
        )}
        {!error && !letters && (
          <div data-testid="goodwill-loading">
            <LoadingPanel label="Loading goodwill letters..." />
          </div>
        )}
        {letters && letters.length > 0 && <Stats letters={letters} />}
        {letters && <Letters letters={letters} />}
        <CheckList title="Before you write" items={TIPS} />
      </div>
    </div>
  );
}
