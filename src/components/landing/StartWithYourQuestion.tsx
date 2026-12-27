import Link from "next/link";

/**
 * Pain-point entry paths: visitors start from what's worrying them, then see
 * which parts of Fynvita the coach combines to answer it. Every path ends in a
 * real page.
 */

const PATHS = [
  { q: "There's something wrong on my credit report", uses: ["Credit", "Disputes", "Protection"], href: "/credit" },
  { q: "I want to be debt-free sooner", uses: ["Debt", "Cash flow", "Credit"], href: "/financial-hub" },
  { q: "My money disappears every month", uses: ["Budgets", "Subscriptions", "Bills"], href: "/financial-hub" },
  { q: "Am I on the right student-loan plan?", uses: ["IDR", "PSLF", "Cash flow"], href: "/loans" },
  { q: "I want to start investing without guessing", uses: ["Paper trading", "Research", "Risk"], href: "/invest" },
  { q: "I'm worried about identity theft", uses: ["Dark-web monitoring", "Freeze", "Recovery plan"], href: "/features" },
];

export default function StartWithYourQuestion() {
  return (
    <ul className="grid gap-px overflow-hidden rounded-2xl border border-gray-200 bg-gray-200 sm:grid-cols-2 lg:grid-cols-3 dark:border-slate-700 dark:bg-slate-700">
      {PATHS.map((p) => (
        <li key={p.q} className="bg-white dark:bg-slate-900">
          <Link
            href={p.href}
            className="group flex h-full flex-col gap-4 p-6 transition-colors hover:bg-emerald-50/60 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-600 motion-reduce:transition-none dark:hover:bg-emerald-900/10"
          >
            <span className="text-md font-semibold leading-snug text-gray-900 dark:text-white">
              “{p.q}”
            </span>
            <span className="mt-auto flex flex-wrap items-center gap-2">
              {p.uses.map((u) => (
                <span key={u} className="rounded-full bg-gray-100 px-2.5 py-1 text-sm font-medium text-gray-700 dark:bg-slate-800 dark:text-slate-300">
                  {u}
                </span>
              ))}
              <span aria-hidden="true" className="ml-auto text-emerald-700 transition-transform group-hover:translate-x-1 motion-reduce:transition-none dark:text-emerald-400">
                →
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
