import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import {
  MARKETPLACE_SECTIONS,
  type MarketplaceSection,
} from "@/components/marketplace/sections";
import { PageHeading, HEADING, MUTED } from "@/components/marketplace/ui";

export const metadata = {
  title: "Marketplace | Fynvita",
  description:
    "Calculators, credit product comparisons and listings from outside providers.",
};

function SectionList({ kind }: { kind: MarketplaceSection["kind"] }) {
  return (
    <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {MARKETPLACE_SECTIONS.filter((s) => s.kind === kind).map((section) => (
        <li key={section.href}>
          <Link
            href={section.href}
            className="flex h-full items-start gap-3 rounded-lg border border-gray-200 bg-white p-4 hover:border-emerald-500 dark:border-slate-700 dark:bg-slate-800"
          >
            <Icon
              name={section.icon}
              className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600"
            />
            <span>
              <span className="block font-medium text-gray-900 dark:text-white">
                {section.name}
              </span>
              <span className={`mt-1 block ${MUTED}`}>
                {section.description}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function MarketplacePage() {
  return (
    <div className="space-y-8">
      <PageHeading title="Marketplace">
        Work out the cost of a loan or card, and see outside providers when
        they are listed.
      </PageHeading>
      <section aria-labelledby="marketplace-tools">
        <h2 id="marketplace-tools" className={HEADING}>
          Tools and comparisons
        </h2>
        <SectionList kind="tool" />
      </section>
      <section aria-labelledby="marketplace-listings">
        <h2 id="marketplace-listings" className={HEADING}>
          Outside providers
        </h2>
        <p className={`mt-1 ${MUTED}`}>
          Fynvita does not check or endorse the companies listed here. Some
          sections have no listings yet.
        </p>
        <SectionList kind="listing" />
      </section>
    </div>
  );
}
