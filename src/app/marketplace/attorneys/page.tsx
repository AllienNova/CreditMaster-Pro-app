"use client";

import ProviderDirectory from "@/components/marketplace/ProviderDirectory";
import { CARD, HEADING, MUTED } from "@/components/marketplace/ui";

/** Consumer-law firms, from GET /api/marketplace/providers?category=legal. */
export default function AttorneysPage() {
  return (
    <ProviderDirectory
      category="legal"
      title="Credit attorneys"
      subtitle="Consumer-law firms"
      emptyTitle="No law firms are listed yet"
      emptyBody="Your state bar association can refer you to a consumer-law attorney."
      note={
        <section aria-labelledby="when-attorney" className={CARD}>
          <h2 id="when-attorney" className={HEADING}>
            When to talk to an attorney
          </h2>
          <p className={`mt-1 ${MUTED}`}>
            If a bureau or creditor will not fix an error, a collector is
            harassing you, someone has used your identity, or you are being
            sued over a debt.
          </p>
        </section>
      }
    />
  );
}
