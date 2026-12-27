"use client";

import Link from "next/link";
import { useState } from "react";

/**
 * "Everything is connected" — every product area, the real tools inside it,
 * and which other areas it feeds. Replaces the old icon-card grid: instead of
 * six generic tiles, a visitor sees the actual breadth of the app and why it
 * lives in one place. Tool lists mirror shipped routes; keep them in sync with
 * docs/launch/marketing-claims-checklist.md.
 */

type AreaKey = "credit" | "cash" | "debt" | "invest" | "loans" | "tax" | "protect";

interface Area {
  key: AreaKey;
  name: string;
  short: string;
  line: string;
  href: string;
  tools: string[];
  links: Partial<Record<AreaKey, string>>;
}

const AREAS: Area[] = [
  {
    key: "credit",
    name: "Credit",
    short: "Credit",
    line: "Monitor all three bureaus, understand every factor, and fix what's wrong.",
    href: "/credit",
    tools: [
      "Experian, Equifax & TransUnion monitoring and alerts",
      "Score factors, history and a score simulator",
      "AI-drafted dispute letters with status tracking",
      "Goodwill, pay-for-delete and inquiry letters",
      "Utilization, credit-age and credit-mix plans",
      "Secured card, builder loan and authorized-user guides",
      "Credit report upload and analysis",
    ],
    links: {
      debt: "Paying down cards lowers utilization",
      cash: "Payment dates are planned around your paydays",
      protect: "New accounts and inquiries trigger fraud checks",
    },
  },
  {
    key: "cash",
    name: "Cash flow",
    short: "Cash flow",
    line: "Every account in one place, with a budget that adjusts to real life.",
    href: "/financial-hub",
    tools: [
      "Bank and card linking through Plaid, read-only",
      "Smart and zero-based budgets with transaction rules",
      "Bills, subscriptions and a cancellation wizard",
      "Bill negotiation scripts",
      "Auto-save rules and savings goals",
      "Cash-flow forecast and weekly summary",
      "Net worth, including real estate and crypto",
    ],
    links: {
      debt: "Your surplus sets how fast debt can go",
      invest: "What's left decides what you can invest",
      loans: "Loan payments are part of the monthly plan",
    },
  },
  {
    key: "debt",
    name: "Debt",
    short: "Debt",
    line: "A payoff plan built from your real balances and rates.",
    href: "/financial-hub",
    tools: [
      "Snowball and avalanche payoff plans, side by side",
      "Debt-free date that updates as you pay",
      "Negotiation scripts for lenders and collectors",
      "Consolidation options from the marketplace",
    ],
    links: {
      credit: "Lower balances raise your score",
      cash: "Extra payments come from your surplus",
    },
  },
  {
    key: "invest",
    name: "Investing",
    short: "Investing",
    line: "Research, practice and trade with an AI that explains the risk.",
    href: "/invest",
    tools: [
      "Holdings, performance and dividends",
      "Risk analysis and rebalancing",
      "Per-symbol AI research, watchlists and signals",
      "Crypto tracking",
      "Paper trading, strategies, backtests and a journal",
      "Live trades and fractional shares through a brokerage partner",
    ],
    links: {
      tax: "Sales create gains to plan for",
      cash: "Contributions come from your monthly plan",
    },
  },
  {
    key: "loans",
    name: "Student loans",
    short: "Loans",
    line: "A student-loan agent that knows the programs and your numbers.",
    href: "/loans",
    tools: [
      "Income-driven repayment plan comparison",
      "PSLF qualifying-payment tracking",
      "Forgiveness program finder",
      "Payoff calculator and recertification reminders",
      "Student-loan dispute support",
    ],
    links: {
      cash: "Your payment is part of the budget",
      tax: "Interest can be deductible",
    },
  },
  {
    key: "tax",
    name: "Taxes",
    short: "Taxes",
    line: "Deadlines, documents and decisions before they're due.",
    href: "/features#tax",
    tools: [
      "Tax calendar and deadline reminders",
      "Document vault for W-2s, 1099s and receipts",
      "Deduction tracker",
      "What-if scenarios for the year",
      "Tax-loss harvesting insights from your portfolio",
    ],
    links: {
      invest: "Harvesting losses offsets gains",
      loans: "Student-loan interest reduces taxable income",
    },
  },
  {
    key: "protect",
    name: "Protection",
    short: "Protect",
    line: "Catch identity problems early and know exactly what to do.",
    href: "/features",
    tools: [
      "Dark-web and identity monitoring",
      "Step-by-step identity-theft recovery plan",
      "Credit freeze help for all three bureaus",
      "Two-step sign-in and Face ID app lock",
      "Export or delete your data any time",
    ],
    links: {
      credit: "Fraud shows up on your reports first",
    },
  },
];

// Positions on a 100×100 square: coach in the centre, areas on a ring.
const POS: Record<AreaKey, { x: number; y: number }> = (() => {
  const out = {} as Record<AreaKey, { x: number; y: number }>;
  AREAS.forEach((a, i) => {
    const t = (-90 + (360 / AREAS.length) * i) * (Math.PI / 180);
    out[a.key] = { x: 50 + 38 * Math.cos(t), y: 50 + 38 * Math.sin(t) };
  });
  return out;
})();

function edge(a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return {
    left: `${a.x}%`,
    top: `${a.y}%`,
    width: `${Math.hypot(dx, dy)}%`,
    transform: `rotate(${Math.atan2(dy, dx)}rad)`,
  };
}

const PAIRS: [AreaKey, AreaKey][] = (() => {
  const seen = new Set<string>();
  const out: [AreaKey, AreaKey][] = [];
  AREAS.forEach((a) =>
    (Object.keys(a.links) as AreaKey[]).forEach((b) => {
      const k = [a.key, b].sort().join("-");
      if (!seen.has(k)) {
        seen.add(k);
        out.push([a.key, b]);
      }
    }),
  );
  return out;
})();

export default function AreaExplorer() {
  const [active, setActive] = useState<AreaKey>("credit");
  const area = AREAS.find((a) => a.key === active)!;
  const totalTools = AREAS.reduce((n, a) => n + a.tools.length, 0);

  return (
    <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-16">
      {/* Map */}
      <div className="relative mx-auto aspect-square w-full max-w-[520px]" aria-hidden="false">
        {PAIRS.map(([a, b]) => {
          const on = a === active || b === active;
          return (
            <span
              key={`${a}-${b}`}
              aria-hidden="true"
              className={`absolute h-[2px] origin-left rounded-full transition-colors duration-300 motion-reduce:transition-none ${
                on ? "bg-emerald-500" : "bg-gray-200 dark:bg-slate-700"
              }`}
              style={edge(POS[a], POS[b])}
            />
          );
        })}
        {AREAS.map((a) => (
          <span
            key={`c-${a.key}`}
            aria-hidden="true"
            className="absolute h-px origin-left border-t border-dashed border-gray-300 dark:border-slate-600"
            style={edge({ x: 50, y: 50 }, POS[a.key])}
          />
        ))}

        <div
          className="absolute left-1/2 top-1/2 flex h-[26%] w-[26%] -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-full bg-gray-900 text-center text-white shadow-lg dark:bg-white dark:text-gray-900"
        >
          <span className="text-sm font-medium opacity-80">AI coach</span>
          <span className="text-sm font-semibold leading-tight">sees all of it</span>
        </div>

        {AREAS.map((a) => {
          const on = a.key === active;
          const linked = !on && Boolean(area.links[a.key]);
          return (
            <button
              key={a.key}
              type="button"
              onClick={() => setActive(a.key)}
              aria-pressed={on}
              aria-label={`${a.name}: ${a.tools.length} tools`}
              className={`absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full border px-3 py-2 text-sm font-semibold shadow-sm transition-all duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 motion-reduce:transition-none sm:px-4 sm:py-2.5 sm:text-base ${
                on
                  ? "scale-105 border-emerald-700 bg-emerald-700 text-white"
                  : linked
                    ? "border-emerald-500 bg-white text-emerald-700 dark:bg-slate-800 dark:text-emerald-300"
                    : "border-gray-200 bg-white text-gray-700 hover:border-gray-400 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
              }`}
              style={{ left: `${POS[a.key].x}%`, top: `${POS[a.key].y}%` }}
            >
              <span className="sm:hidden">{a.short}</span>
              <span className="hidden sm:inline">{a.name}</span>
            </button>
          );
        })}
      </div>

      {/* Detail */}
      <div aria-live="polite" className="min-w-0">
        <p className="text-sm font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
          {area.tools.length} of {totalTools}+ tools
        </p>
        <h3 className="mt-2 text-xl font-bold tracking-tight text-gray-900 dark:text-white">{area.name}</h3>
        <p className="mt-2 text-base text-gray-600 dark:text-slate-300">{area.line}</p>

        <ul className="mt-6 grid gap-x-8 gap-y-3 sm:grid-cols-2">
          {area.tools.map((t) => (
            <li key={t} className="flex gap-3 text-base text-gray-800 dark:text-slate-200">
              <span aria-hidden="true" className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
              {t}
            </li>
          ))}
        </ul>

        <div className="mt-8 border-t border-gray-200 pt-6 dark:border-slate-700">
          <p className="text-sm font-semibold text-gray-900 dark:text-white">Connected to</p>
          <ul className="mt-3 space-y-2">
            {(Object.entries(area.links) as [AreaKey, string][]).map(([k, why]) => (
              <li key={k}>
                <button
                  type="button"
                  onClick={() => setActive(k)}
                  className="group flex w-full items-baseline gap-3 rounded-lg px-3 py-2 text-left hover:bg-emerald-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-600 dark:hover:bg-emerald-900/20"
                >
                  <span className="font-semibold text-emerald-700 group-hover:underline dark:text-emerald-400">
                    {AREAS.find((x) => x.key === k)!.name}
                  </span>
                  <span className="text-sm text-gray-600 dark:text-slate-400">{why}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>

        <Link
          href={area.href}
          className="mt-6 inline-flex items-center gap-1 font-semibold text-gray-900 underline decoration-emerald-500 decoration-2 underline-offset-4 hover:text-emerald-700 dark:text-white"
        >
          Explore {area.name.toLowerCase()} <span aria-hidden="true">→</span>
        </Link>
      </div>
    </div>
  );
}
