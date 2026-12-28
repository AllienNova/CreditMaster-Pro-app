/**
 * The negotiation service writes scripts and talking points around a fixed
 * table of competitor prices. Read aloud, they have the customer claim an offer
 * nobody made. Until that table is real, the competitor and price become blanks
 * the customer fills in, and points that quote the table are dropped.
 */

import type { BillNegotiation } from "@/lib/financial/types/bill-negotiation.types";

export const COMPETITOR_BLANK = "[COMPETITOR YOU CHECKED]";
export const PRICE_BLANK = "[THEIR PRICE]";

const ASSUMED_MARKET_POINT =
  /market average|competitor rates start|potential savings/i;

export function withoutAssumedOffers(
  script: string,
  competitors: ReadonlyArray<{ provider: string; rate: number }> = [],
): string {
  return competitors.reduce(
    (text, { provider, rate }) =>
      text
        .split("\n")
        .map((line) =>
          line.includes(provider)
            ? line
                .replaceAll(provider, COMPETITOR_BLANK)
                .replace(
                  new RegExp(`(\\[COMPETITOR YOU CHECKED\\].*?)\\$${rate}\\b`),
                  `$1${PRICE_BLANK}`,
                )
            : line,
        )
        .join("\n"),
    script,
  );
}

export function ownTalkingPoints(negotiation: BillNegotiation): string[] {
  return (negotiation.talkingPoints ?? []).filter(
    (point) => !ASSUMED_MARKET_POINT.test(point),
  );
}
