/**
 * "A year with Fynvita" — the breadth of the product told through the moments
 * it actually shows up for, month by month. Static; scrolls sideways on phones.
 */

const MOMENTS = [
  { month: "Jan", area: "Student loans", title: "Recertify on time", body: "A reminder to recertify income-driven repayment, with an estimate of the payment from the income you enter." },
  { month: "Feb", area: "Taxes", title: "Documents in one place", body: "Keep W-2s and 1099s in the vault. The deduction tracker adds up what you log." },
  { month: "Apr", area: "Credit", title: "Check your report", body: "Read your report, look for an inquiry you don't recognise, and draft a letter if it isn't yours." },
  { month: "Jun", area: "Cash flow", title: "Mid-year reset", body: "Look for subscriptions you stopped using and bills worth negotiating, with a script to do it." },
  { month: "Sep", area: "Investing", title: "Rebalance with reasons", body: "See where your portfolio has drifted from your target, and what a change would trade off." },
  { month: "Dec", area: "Taxes", title: "Harvest before year-end", body: "Find losses that could offset this year's gains, and estimate what to set aside." },
];

export default function YearWithFynvita() {
  return (
    <ol
      tabIndex={0}
      aria-label="Monthly Fynvita milestones"
      className="-mx-6 flex snap-x snap-mandatory gap-4 overflow-x-auto px-6 pb-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700 lg:mx-0 lg:grid lg:grid-cols-3 lg:gap-6 lg:overflow-visible lg:px-0"
    >
      {MOMENTS.map((m) => (
        <li
          key={m.month + m.title}
          className="flex w-[78%] shrink-0 snap-start flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-800 sm:w-[46%] lg:w-auto"
        >
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-xl font-bold tabular-nums text-gray-900 dark:text-white">{m.month}</span>
            <span className="text-sm font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">{m.area}</span>
          </div>
          <h3 className="text-md font-semibold text-gray-900 dark:text-white">{m.title}</h3>
          <p className="text-base leading-relaxed text-gray-600 dark:text-slate-300">{m.body}</p>
        </li>
      ))}
    </ol>
  );
}
