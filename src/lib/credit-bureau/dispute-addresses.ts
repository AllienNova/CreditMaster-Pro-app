/**
 * The nationwide bureaus as a dispute letter addresses them: the name a letter
 * uses, and where each bureau takes disputes by mail, as each source printed
 * it when read on 2026-10-24 (ADR-0019):
 *
 * - Experian: experian.com/disputes/main.html, under "Dispute by Mail".
 * - Equifax: its Dispute Request Form, assets.equifax.com/assets/personal/Dispute.pdf,
 *   linked from equifax.com/personal/contact-us/. The FTC's page prints ZIP
 *   30348; Equifax's own form prints 30374.
 * - TransUnion: transunion.com refuses automated reads, so this is the FTC's
 *   consumer.ftc.gov/articles/disputing-errors-your-credit-reports. Confirm it on
 *   transunion.com/credit-disputes/dispute-your-credit/mail-or-phone before launch.
 *
 * Re-check all three yearly.
 */

import type { Bureau } from "@/types/credit-bureau";

export const BUREAU_NAMES: Readonly<Record<Bureau, string>> = {
  experian: "Experian",
  equifax: "Equifax",
  transunion: "TransUnion",
};

export const BUREAU_DISPUTE_ADDRESSES: Readonly<Record<Bureau, string>> = {
  experian: ["Experian", "P.O. Box 4500", "Allen, TX 75013"].join("\n"),
  equifax: [
    "Equifax Information Services LLC",
    "P.O. Box 740256",
    "Atlanta, GA 30374",
  ].join("\n"),
  transunion: [
    "TransUnion LLC",
    "Consumer Dispute Center",
    "P.O. Box 2000",
    "Chester, PA 19016",
  ].join("\n"),
};
