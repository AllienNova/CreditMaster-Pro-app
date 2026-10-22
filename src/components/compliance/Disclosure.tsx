import Link from "next/link";

/**
 * Shared regulatory disclosures for money, credit and investing surfaces.
 *
 * Before this component, "not financial advice", "past performance" and
 * "involves risk" appeared in zero files, and the CROA consumer-rights
 * statement existed only inside /terms. Mounted from section layouts so every
 * page in trading, investments, credit repair, disputes and AI guidance
 * carries the right notice without each page remembering to.
 *
 * Copy is a product baseline, not legal sign-off: have counsel review before
 * public launch.
 */

export type DisclosureVariant = "investing" | "trading" | "advice" | "croa";

const COPY: Record<DisclosureVariant, { title: string; body: React.ReactNode }> = {
  investing: {
    title: "Investing involves risk",
    body: (
      <>
        Investments can lose value, including the money you put in. Past
        performance does not guarantee future results. Fynvita provides
        educational information and tools, not personalized investment, tax or
        legal advice. Prices and analysis may be delayed or incomplete.
      </>
    ),
  },
  trading: {
    title: "Trading involves substantial risk",
    body: (
      <>
        Trading can result in losses greater than you expect. Paper trading uses
        simulated money and simulated fills; results do not reflect real market
        conditions and do not predict live results. Signals and strategies are
        educational and are not a recommendation to buy or sell any security.
      </>
    ),
  },
  advice: {
    title: "General information, not financial advice",
    body: (
      <>
        AI-generated guidance can be wrong or incomplete. It is general
        information to help you think through decisions, not personalized
        financial, tax, legal or investment advice. Check important decisions
        with a qualified professional.
      </>
    ),
  },
  croa: {
    title: "Your credit rights",
    body: (
      <>
        You have a right to dispute inaccurate information in your credit report
        by contacting the credit bureau directly, at no cost. However, no one —
        including you, Fynvita or any credit repair company — has the right to
        have accurate, current and verifiable information removed from your
        credit report. Fynvita is a self-service software tool, not a credit
        repair organization: you decide what to dispute and you send it. Results
        are not guaranteed.{" "}
        <Link href="/terms#not-credit-repair" className="underline underline-offset-2">
          Learn more in our Terms
        </Link>
        .
      </>
    ),
  },
};

export function Disclosure({
  variant,
  className = "",
}: {
  variant: DisclosureVariant;
  className?: string;
}) {
  const { title, body } = COPY[variant];
  return (
    <aside
      role="note"
      aria-label={title}
      data-disclosure={variant}
      className={`mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6 ${className}`}
    >
      <div className="rounded-lg border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800/60 p-4 text-xs leading-relaxed text-gray-700 dark:text-slate-300">
        <p className="font-semibold text-gray-900 dark:text-white mb-1">{title}</p>
        <p>{body}</p>
      </div>
    </aside>
  );
}

/** A section layout that appends a disclosure below every page in it. */
export function withDisclosureLayout(variant: DisclosureVariant) {
  return function DisclosureLayout({ children }: { children: React.ReactNode }) {
    return (
      <>
        {children}
        <Disclosure variant={variant} />
      </>
    );
  };
}

export default Disclosure;
