"use client";

import Link from "next/link";
import ProviderDirectory from "@/components/marketplace/ProviderDirectory";
import {
  CARD,
  HEADING,
  MUTED,
  SECONDARY,
} from "@/components/marketplace/ui";

const FTC_GUIDE = "https://consumer.ftc.gov/articles/fixing-your-credit-faqs";

/** The three points follow the FTC guide linked beneath them. */
function BeforeYouPay() {
  return (
    <section aria-labelledby="before-you-pay" className={CARD}>
      <h2 id="before-you-pay" className={HEADING}>
        Before you pay anyone
      </h2>
      <ul className={`mt-3 list-disc space-y-1 pl-5 ${MUTED}`}>
        <li>Disputing mistakes on your credit report yourself is free.</li>
        <li>No company can remove information that is true.</li>
        <li>
          It is illegal for a credit repair company to charge you before it
          helps you.
        </li>
      </ul>
      <p className={`mt-3 ${MUTED}`}>
        Source:{" "}
        <a
          href={FTC_GUIDE}
          target="_blank"
          rel="noopener noreferrer"
          className="text-emerald-700 underline"
        >
          Federal Trade Commission, fixing your credit
        </a>
        .
      </p>
    </section>
  );
}

export default function ServicesPage() {
  return (
    <ProviderDirectory
      category="credit_repair"
      title="Credit repair services"
      subtitle="Companies that offer to dispute errors for you"
      emptyTitle="No credit repair services are listed yet"
      emptyBody={
        <>
          <p className="mb-3">
            You can write your own dispute letter in Fynvita instead.
          </p>
          <Link href="/disputes/new" className={SECONDARY}>
            Draft a dispute letter
          </Link>
        </>
      }
      note={<BeforeYouPay />}
    />
  );
}
