/** Introduces the score simulator and links to the page that hosts it. */

import Link from "next/link";
import {
  BODY_CLASS,
  HEADING_CLASS,
  PANEL_CLASS,
  PRIMARY_BUTTON_CLASS,
} from "@/components/credit/ScreenParts";

export default function CreditScoreSimulator() {
  return (
    <section className={PANEL_CLASS}>
      <h2 className={HEADING_CLASS}>How could a change affect your credit?</h2>
      <p className={`mt-2 ${BODY_CLASS}`}>
        Paying down a card, missing a payment or opening an account can each
        change what a lender sees. See which parts of a credit report each one
        touches.
      </p>
      <Link
        href="/credit-builder/score-simulator"
        className={`mt-5 ${PRIMARY_BUTTON_CLASS}`}
      >
        Open the simulator
      </Link>
    </section>
  );
}
