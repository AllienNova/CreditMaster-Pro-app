/**
 * Credit utilization. Hosts the same tool as Credit Repair, so there is one version of
 * it. It never shows a projected score.
 */

import UtilizationOptimizer from "@/components/credit-repair/UtilizationOptimizer";
import { PageHeader } from "@/components/credit/ScreenParts";

export const metadata = { title: "Credit utilization | Fynvita" };

export default function UtilizationPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader
        title="Credit utilization"
        back={{ href: "/credit-builder", label: "Credit Builder" }}
      >
        See how much of each limit you are using and how to split a payment across your cards.
      </PageHeader>
      <UtilizationOptimizer />
    </div>
  );
}
