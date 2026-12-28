/**
 * Pay for delete. Hosts the same tool as Credit Repair, so there is one version of
 * it. The page it replaced
 * quoted success rates and point gains that had no source.
 */

import PayForDeleteNegotiator from "@/components/credit-repair/PayForDeleteNegotiator";
import { PageHeader } from "@/components/credit/ScreenParts";

export const metadata = { title: "Pay for delete | Fynvita" };

export default function PayForDeletePage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader
        title="Pay for delete"
        back={{ href: "/credit-builder", label: "Credit Builder" }}
      >
        Write scripts that ask a collector to remove an account in return for payment. They can say no.
      </PageHeader>
      <PayForDeleteNegotiator />
    </div>
  );
}
