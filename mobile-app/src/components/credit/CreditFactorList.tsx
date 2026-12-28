import React from "react";
import type { CreditFactor } from "../../services/api/types";
import type { UnavailableCreditFactor } from "../../services/api/credit";
import { Body, Fact, Note, Section } from "./ScreenKit";

const STATUS_LABELS: Record<NonNullable<CreditFactor["status"]>, string> = {
  excellent: "Excellent",
  good: "Good",
  fair: "Fair",
  poor: "Poor",
  very_poor: "Very poor",
};

/** Factors worked out from the person's own linked accounts. */
export function MeasuredFactors({
  factors,
}: {
  factors: readonly CreditFactor[];
}) {
  return (
    <>
      {factors.map((factor) => (
        <Section key={factor.id} title={factor.name}>
          {factor.status ? (
            <Fact label="Rating" value={STATUS_LABELS[factor.status]} />
          ) : null}
          {factor.value ? <Fact label="Measured" value={factor.value} /> : null}
          <Body>{factor.description}</Body>
          {factor.recommendation ? <Note>{factor.recommendation}</Note> : null}
        </Section>
      ))}
    </>
  );
}

/** Factors that cannot be worked out yet, each with what is missing. */
export function UnmeasuredFactors({
  factors,
}: {
  factors: readonly UnavailableCreditFactor[];
}) {
  if (factors.length === 0) return null;
  return (
    <Section title="Not measured yet">
      {factors.map((factor) => (
        <Fact key={factor.id} label={factor.name} value={factor.blockedBy} />
      ))}
    </Section>
  );
}
