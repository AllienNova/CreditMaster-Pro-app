"use client";

/**
 * Federal estimated tax dates, with amounts when an income is on file.
 */

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { currentPaymentYear, formatDay } from "../_components/format";
import {
  CARD,
  HEADING,
  INPUT,
  LABEL,
  LINK,
  MUTED,
} from "../_components/styles";
import { RequestError } from "../_components/TaxMessages";
import { useTaxRequest } from "../_components/useTaxRequest";

interface TaxCalendar {
  year: number;
  profileMissing: boolean;
  deadlines: { quarter: number; date: string; incomePeriod: string }[];
  events: { id: string; date: string; description: string }[];
}

const isPast = (isoDate: string) =>
  isoDate.slice(0, 10) < new Date().toISOString().slice(0, 10);

export default function TaxCalendarPage() {
  const [year, setYear] = useState(currentPaymentYear);
  const [years] = useState(() => [
    currentPaymentYear(),
    currentPaymentYear() + 1,
  ]);
  const { data, error, isLoading, send } = useTaxRequest<{
    data: TaxCalendar;
  }>();

  const load = useCallback(
    () => void send(`/api/tax/calendar?year=${year}`),
    [send, year],
  );
  useEffect(load, [load]);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-900">
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
            Tax payment dates
          </h1>
          <p className={`mt-1 ${MUTED}`}>
            Federal estimated tax is for income with no tax taken out, such as
            self-employment. If your employer takes tax from your pay, you may
            not need to make these payments.
          </p>
        </div>

        <div className="max-w-xs">
          <label htmlFor="tax-year" className={LABEL}>
            Tax year
          </label>
          <select
            id="tax-year"
            value={year}
            onChange={(event) => setYear(Number(event.target.value))}
            className={INPUT}
          >
            {years.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>

        {isLoading && (
          <p role="status" className={MUTED}>
            Loading dates...
          </p>
        )}
        {error && <RequestError message={error} onRetry={load} />}
        {data && <Deadlines calendar={data.data} />}
      </div>
    </div>
  );
}

function Deadlines({ calendar }: { calendar: TaxCalendar }) {
  const { year, deadlines, events, profileMissing } = calendar;
  const amountFor = (date: string) =>
    events.find((event) => event.date.slice(0, 10) === date)?.description;
  const next = deadlines.find(({ date }) => !isPast(date));

  return (
    <section aria-labelledby="deadlines" className={CARD}>
      <h2 id="deadlines" className={HEADING}>
        Estimated tax for {year}
      </h2>
      <ol className="mt-4 divide-y divide-gray-200 dark:divide-slate-700">
        {deadlines.map(({ quarter, date, incomePeriod }) => (
          <li key={quarter} className="py-4">
            <h3 className="font-medium text-gray-900 dark:text-white">
              <time dateTime={date}>{formatDay(date)}</time>
              {isPast(date) && (
                <span className={`ml-2 font-normal ${MUTED}`}>Passed</span>
              )}
              {date === next?.date && (
                <span className="ml-2 font-normal text-emerald-700 dark:text-emerald-400">
                  Next
                </span>
              )}
            </h3>
            <p className={MUTED}>
              Payment {quarter} of 4, for income from {incomePeriod}
            </p>
            {amountFor(date) && (
              <p className={`mt-1 ${MUTED}`}>{amountFor(date)}</p>
            )}
          </li>
        ))}
      </ol>
      {profileMissing && (
        <p className={`mt-4 ${MUTED}`}>
          We do not have your income for {year}, so we cannot say how much to
          pay. You can{" "}
          <Link href="/tax" className={LINK}>
            estimate your tax
          </Link>{" "}
          from figures you enter.
        </p>
      )}
      <p className={`mt-4 ${MUTED}`}>
        Dates are from IRS{" "}
        <a
          href="https://www.irs.gov/forms-pubs/about-form-1040-es"
          target="_blank"
          rel="noopener noreferrer"
          className={LINK}
        >
          Form 1040-ES
        </a>
        . Your state may have its own dates. We do not send reminders.
      </p>
    </section>
  );
}
