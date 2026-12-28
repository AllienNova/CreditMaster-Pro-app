/**
 * Auto insurance explainer. Definitions and rating factors follow the NAIC
 * consumer guide linked at the bottom of the page. No insurer is connected,
 * so there are no quotes.
 */
import Link from "next/link";
import {
  CARD,
  EmptyCard,
  HEADING,
  MUTED,
  PageHeading,
  SECONDARY,
} from "@/components/marketplace/ui";

export const metadata = {
  title: "Auto insurance | Fynvita",
  description: "What each type of auto cover pays for and what affects the price.",
};

const NAIC_GUIDE = "https://content.naic.org/consumer/auto-insurance.htm";

const COVERAGE = [
  {
    name: "Liability",
    detail:
      "Pays for injury and property damage you cause to other people. Most states require some insurance to drive.",
  },
  {
    name: "Collision",
    detail:
      "Pays for damage to your car when it hits another car or an object. Not required by law, but a lender or lessor may require it.",
  },
  {
    name: "Comprehensive",
    detail:
      "Pays for most other damage to your car, such as fire, severe weather, vandalism, floods and theft.",
  },
  {
    name: "Uninsured motorist",
    detail:
      "Pays if you are injured by a hit-and-run driver or a driver without insurance.",
  },
];

const PRICE_FACTORS = [
  "Your driving record",
  "Where you live and drive",
  "How many miles you drive each year",
  "The make and model of the car",
  "Whether you have had insurance before",
  "Age, and in some states gender and marital status",
];

export default function AutoInsurancePage() {
  return (
    <div className="space-y-8">
      <PageHeading title="Auto insurance">
        What each type of cover pays for, and what affects the price.
      </PageHeading>

      <section aria-labelledby="cover-types" className={CARD}>
        <h2 id="cover-types" className={HEADING}>
          Types of cover
        </h2>
        <dl className="mt-4 grid gap-5 sm:grid-cols-2">
          {COVERAGE.map(({ name, detail }) => (
            <div key={name}>
              <dt className="font-medium text-gray-900 dark:text-white">
                {name}
              </dt>
              <dd className={`mt-1 ${MUTED}`}>{detail}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="price-factors" className={CARD}>
        <h2 id="price-factors" className={HEADING}>
          What insurers look at
        </h2>
        <ul className={`mt-3 list-disc space-y-1 pl-5 ${MUTED}`}>
          {PRICE_FACTORS.map((factor) => (
            <li key={factor}>{factor}</li>
          ))}
        </ul>
        <p className={`mt-4 ${MUTED}`}>
          Source:{" "}
          <a
            href={NAIC_GUIDE}
            target="_blank"
            rel="noopener noreferrer"
            className="text-emerald-700 underline"
          >
            National Association of Insurance Commissioners, auto insurance
          </a>
          . Rules differ by state, so check with your state insurance
          department.
        </p>
      </section>

      <EmptyCard title="No quotes here yet">
        <p className="mb-3">
          Fynvita is not connected to an insurer. Ask insurers for quotes using
          the same cover and deductible, so the prices can be compared.
        </p>
        <Link href="/marketplace/auto-loans" className={SECONDARY}>
          Work out auto loan costs
        </Link>
      </EmptyCard>
    </div>
  );
}
