/**
 * Goodwill letter. Hosts the same tool as Credit Repair, so there is one version of
 * it. The page it replaced
 * put invented hardship stories and success rates in front of the reader.
 */

import GoodwillLetterGenerator from "@/components/credit-repair/GoodwillLetterGenerator";
import { PageHeader } from "@/components/credit/ScreenParts";

export const metadata = { title: "Goodwill letter | Fynvita" };

export default function GoodwillPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader
        title="Goodwill letter"
        back={{ href: "/credit-builder", label: "Credit Builder" }}
      >
        Ask a creditor to remove a late payment as a courtesy. They can say no.
      </PageHeader>
      <GoodwillLetterGenerator />
    </div>
  );
}
