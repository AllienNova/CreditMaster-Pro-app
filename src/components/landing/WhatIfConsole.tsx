"use client";

import { useId, useState } from "react";

/**
 * Hero "what if" console. One input (an extra card payment) and the numbers it
 * moves across credit, cash flow and debt — the product's core idea, shown
 * rather than claimed. Everything here is a labelled sample account; the score
 * figure is a range estimate, never a promise.
 */

const BALANCE = 2310;
const LIMIT = 10000;
const SURPLUS = 1760;
const EMERGENCY_TARGET = 900;
const BASE_PAYOFF_MONTHS = 31;

const fmt = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

export function computeWhatIf(extra: number) {
  const paid = Math.min(extra, BALANCE);
  const utilization = Math.round(((BALANCE - paid) / LIMIT) * 100);
  const startUtil = Math.round((BALANCE / LIMIT) * 100);
  const drop = startUtil - utilization;
  const scoreLow = drop === 0 ? 0 : Math.max(1, Math.round(drop * 0.4));
  const scoreHigh = drop === 0 ? 0 : Math.round(drop * 0.9) + 2;
  const surplusLeft = SURPLUS - extra;
  const monthsSooner = Math.min(BASE_PAYOFF_MONTHS - 1, Math.round(extra / 210));
  const interestSaved = Math.round(paid * 0.24 * 0.75);

  let note: string;
  if (extra === 0) {
    note = "Your card sits at 23% utilization. Drag the slider to see what an extra payment changes.";
  } else if (surplusLeft < EMERGENCY_TARGET) {
    note = `That leaves ${fmt(surplusLeft)} this month, below your ${fmt(EMERGENCY_TARGET)} emergency target. I'd stop at ${fmt(SURPLUS - EMERGENCY_TARGET)}.`;
  } else if (utilization < 10) {
    note = `Under 10% utilization — usually the band that helps a score most. You still keep ${fmt(surplusLeft)}.`;
  } else {
    note = `Every $100 trims about one point of utilization. ${fmt(Math.max(0, BALANCE - LIMIT * 0.09) - paid)} more gets you under 10%.`;
  }

  return { utilization, scoreLow, scoreHigh, surplusLeft, monthsSooner, interestSaved, note };
}

export default function WhatIfConsole() {
  const [extra, setExtra] = useState(650);
  const id = useId();
  const r = computeWhatIf(extra);
  const tight = r.surplusLeft < EMERGENCY_TARGET;

  return (
    <figure
      aria-labelledby={`${id}-title`}
      className="relative rounded-2xl border border-gray-200 bg-white p-6 shadow-[0_24px_60px_-30px_rgba(15,23,42,0.35)] dark:border-slate-700 dark:bg-slate-800 sm:p-8"
    >
      <div className="flex items-baseline justify-between gap-4">
        <p id={`${id}-title`} className="text-base font-semibold text-gray-900 dark:text-white">
          What if you paid more on your card?
        </p>
        <span className="shrink-0 text-sm font-medium uppercase tracking-wider text-gray-500 dark:text-slate-400">
          Sample account
        </span>
      </div>

      <label htmlFor={`${id}-extra`} className="mt-6 flex items-baseline justify-between text-sm text-gray-600 dark:text-slate-300">
        <span>Extra payment this month</span>
        <span className="text-lg font-bold tabular-nums text-gray-900 dark:text-white">{fmt(extra)}</span>
      </label>
      <input
        id={`${id}-extra`}
        type="range"
        min={0}
        max={1500}
        step={50}
        value={extra}
        onChange={(e) => setExtra(Number(e.target.value))}
        aria-valuetext={`${fmt(extra)} extra`}
        className="mt-3 h-11 w-full cursor-pointer accent-emerald-600"
      />

      <dl className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-gray-200 dark:bg-slate-700" aria-live="polite">
        <Readout label="Card utilization" value={`${r.utilization}%`} sub={`from 23% · ${fmt(LIMIT)} limit`} good={r.utilization < 23} />
        <Readout
          label="Score, next report"
          value={r.scoreHigh === 0 ? "—" : `+${r.scoreLow} to +${r.scoreHigh}`}
          sub="estimate, not a promise"
          good={r.scoreHigh > 0}
        />
        <Readout label="Left over this month" value={fmt(r.surplusLeft)} sub={`emergency target ${fmt(EMERGENCY_TARGET)}`} warn={tight} />
        <Readout
          label="Debt-free"
          value={r.monthsSooner === 0 ? "31 mo" : `${r.monthsSooner} mo sooner`}
          sub={r.interestSaved ? `≈ ${fmt(r.interestSaved)} interest saved` : "at current pace"}
          good={r.monthsSooner > 0}
        />
      </dl>

      <figcaption
        className={`mt-4 flex gap-3 rounded-xl p-4 text-sm leading-relaxed transition-colors motion-reduce:transition-none ${
          tight
            ? "bg-amber-50 text-amber-900 dark:bg-amber-900/30 dark:text-amber-100"
            : "bg-emerald-50 text-emerald-900 dark:bg-emerald-900/30 dark:text-emerald-100"
        }`}
        aria-live="polite"
      >
        <span className="font-semibold">Coach</span>
        <span>{r.note}</span>
      </figcaption>
    </figure>
  );
}

function Readout({ label, value, sub, good, warn }: { label: string; value: string; sub: string; good?: boolean; warn?: boolean }) {
  const tone = warn
    ? "text-amber-700 dark:text-amber-300"
    : good
      ? "text-emerald-700 dark:text-emerald-300"
      : "text-gray-900 dark:text-white";
  return (
    <div className="bg-white p-4 dark:bg-slate-800">
      <dt className="text-sm font-medium text-gray-500 dark:text-slate-400">{label}</dt>
      <dd className={`mt-1 text-md font-bold tabular-nums transition-colors motion-reduce:transition-none ${tone}`}>{value}</dd>
      <dd className="text-sm text-gray-500 dark:text-slate-400">{sub}</dd>
    </div>
  );
}
