/** Works out what a credit builder loan offer would cost, from its own terms. */

import React, { useState } from "react";
import {
  Body,
  BulletList,
  formatDollars,
  NumberField,
  Note,
  parseAmount,
  Result,
  Screen,
  ScreenHeader,
  Section,
} from "../../src/components/credit/ScreenKit";

const HOW_IT_WORKS = [
  "The lender usually holds the money while you make payments.",
  "You get the money at the end, minus any interest and fees.",
  "Payments made on time can help your credit. Late payments can hurt it.",
  "The effect on your score depends on the rest of your report.",
];

const QUESTIONS = [
  "Which credit bureaus do you report to?",
  "What is the APR, and what fees are there?",
  "What happens if I miss a payment or stop early?",
  "Will you run a hard credit check?",
];

function LoanCost({
  payment,
  months,
  fees,
  payout,
}: {
  payment: number | null;
  months: number | null;
  fees: number | null;
  payout: number | null;
}) {
  if (!payment || !months || payout === null) {
    return (
      <Note>
        Enter the payment, the number of months and the amount you get back.
      </Note>
    );
  }
  const paid = payment * months + (fees ?? 0);
  const cost = paid - payout;
  if (cost < 0) {
    return (
      <Result>You would get back more than you pay. Check the figures.</Result>
    );
  }
  return (
    <>
      <Result>{`This loan would cost you ${formatDollars(cost)}.`}</Result>
      <Body>
        {`You would pay ${formatDollars(paid)} in all, based on the terms you entered.`}
      </Body>
    </>
  );
}

export default function CreditBuilderLoanScreen() {
  const [payment, setPayment] = useState("");
  const [months, setMonths] = useState("");
  const [fees, setFees] = useState("");
  const [payout, setPayout] = useState("");

  return (
    <Screen header={<ScreenHeader title="Credit builder loans" />}>
      <Section title="What would it cost?">
        <Body>Use the terms from a lender's offer. Nothing is saved.</Body>
        <NumberField
          label="Monthly payment ($)"
          value={payment}
          onChangeText={setPayment}
        />
        <NumberField
          label="Number of months"
          value={months}
          onChangeText={setMonths}
        />
        <NumberField
          label="Total fees ($)"
          value={fees}
          onChangeText={setFees}
        />
        <NumberField
          label="Amount you get back at the end ($)"
          value={payout}
          onChangeText={setPayout}
        />
        <LoanCost
          payment={parseAmount(payment)}
          months={parseAmount(months)}
          fees={parseAmount(fees)}
          payout={parseAmount(payout)}
        />
      </Section>
      <Section title="How it works">
        <BulletList items={HOW_IT_WORKS} />
      </Section>
      <Section title="Ask the lender">
        <BulletList items={QUESTIONS} />
      </Section>
    </Screen>
  );
}
