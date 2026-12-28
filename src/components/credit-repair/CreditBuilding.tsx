/**
 * Ways to build credit, compared side by side.
 *
 * General education. Costs and timings are described, not quoted, because they
 * differ by provider and we do not track any provider's terms.
 */

import {
  BODY_CLASS,
  HEADING_CLASS,
  PANEL_CLASS,
  SUBHEADING_CLASS,
  ToolLinks,
} from "@/components/credit/ScreenParts";

const OPTIONS = [
  {
    name: "Secured credit card",
    what: "A card backed by a cash deposit, which usually sets your limit.",
    affects: "Payment history, utilization",
    good: "Often easier to get than a regular card. The deposit is normally refundable.",
    watch: "Check for annual fees, and that it reports to all three bureaus.",
  },
  {
    name: "Credit builder loan",
    what: "The lender holds the money while you make payments, then releases it.",
    affects: "Payment history, credit mix",
    good: "You finish with savings. Many lenders do not need a credit score.",
    watch: "Check the interest and fees. A missed payment is reported too.",
  },
  {
    name: "Authorized user",
    what: "Someone adds you to their credit card account.",
    affects: "Age of accounts, utilization",
    good: "Usually free. The cardholder stays responsible for the bill.",
    watch: "Their late payments or high balances can show on your report.",
  },
  {
    name: "Rent reporting",
    what: "A service or landlord reports your rent payments.",
    affects: "Payment history, where the score counts rent",
    good: "Uses a payment you already make. No new debt.",
    watch: "Some charge a fee, and not every score or bureau uses rent.",
  },
] as const;

export default function CreditBuilding() {
  return (
    <div className="space-y-6">
      <section className={PANEL_CLASS}>
        <h2 className={HEADING_CLASS}>Check your report first</h2>
        <p className={`mt-2 max-w-3xl ${BODY_CLASS}`}>
          If your report has mistakes, dispute those before you open anything
          new. If your card balances are high, paying them down may help too.
        </p>
        <div className="mt-4">
          <ToolLinks
            tools={[
              {
                href: "/disputes",
                icon: "document-text",
                title: "Disputes",
                description: "Challenge items that are wrong",
              },
              {
                href: "/credit-repair/cards",
                icon: "credit-card",
                title: "Card utilization",
                description: "Plan how to pay cards down",
              },
            ]}
          />
        </div>
      </section>

      <section className={PANEL_CLASS}>
        <h2 className={HEADING_CLASS}>Ways to build credit</h2>
        <ul className="mt-4 grid gap-6 md:grid-cols-2">
          {OPTIONS.map((option) => (
            <li key={option.name}>
              <h3 className={SUBHEADING_CLASS}>{option.name}</h3>
              <p className={`mt-1 ${BODY_CLASS}`}>{option.what}</p>
              <dl className={`mt-3 space-y-2 ${BODY_CLASS}`}>
                <div>
                  <dt className="font-medium text-gray-900 dark:text-white">
                    Part of your score it can affect
                  </dt>
                  <dd>{option.affects}</dd>
                </div>
                <div>
                  <dt className="font-medium text-gray-900 dark:text-white">
                    Good
                  </dt>
                  <dd>{option.good}</dd>
                </div>
                <div>
                  <dt className="font-medium text-gray-900 dark:text-white">
                    Watch for
                  </dt>
                  <dd>{option.watch}</dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>
        <p className={`mt-6 ${BODY_CLASS}`}>
          Each of these takes months of on-time payments to show, and your
          score may not rise.
        </p>
      </section>
    </div>
  );
}
