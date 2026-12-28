/**
 * How to ask a collector to remove an account in return for payment. General
 * guidance: it names no debt, balance or offer as the person's own.
 */

import React from "react";
import { router } from "expo-router";
import {
  Body,
  BulletList,
  Fact,
  LinkRow,
  Screen,
  ScreenHeader,
  Section,
} from "../../src/components/credit/ScreenKit";

const STEPS = [
  {
    title: "Verify the Debt",
    detail:
      "Ask the collector to confirm the debt is yours and the amount is right.",
  },
  {
    title: "Decide What You Can Pay",
    detail: "Choose an amount you can afford without missing other bills.",
  },
  {
    title: "Send Your Request",
    detail: "Offer to pay if they remove the account from your credit reports.",
  },
  {
    title: "Get Written Agreement",
    detail: "Do not pay until the terms are in writing.",
  },
  {
    title: "Make Payment",
    detail: "Pay in a way that leaves you with a record, and keep it.",
  },
  {
    title: "Check Your Reports",
    detail: "Get your reports afterwards to see whether the account is gone.",
  },
];

const TIPS = [
  "Get the agreement in writing before you pay",
  "Do not give a collector access to your bank account",
  "Keep copies of every letter and message",
];

export default function PayForDeleteScreen() {
  return (
    <Screen header={<ScreenHeader title="Pay for delete" />}>
      <Body>
        You offer to pay a collection account, and ask the collector to remove
        it from your credit reports in return.
      </Body>
      <Section title="They can say no">
        <Body>
          Not all collectors agree to this. Some will only mark the account as
          paid, and it stays on your report.
        </Body>
      </Section>
      <Section title="The Process">
        {STEPS.map((step, index) => (
          <Fact
            key={step.title}
            label={`${index + 1}. ${step.title}`}
            value={step.detail}
          />
        ))}
      </Section>
      <Section title="Your Collections">
        <Body>
          We cannot list your collection accounts yet. Your credit reports show
          them if a bureau has any.
        </Body>
        <LinkRow
          title="Your negotiations"
          detail="Any you have started with a collector"
          onPress={() => router.push("/credit-repair/negotiate")}
        />
      </Section>
      <Section title="Negotiation Tips">
        <BulletList items={TIPS} />
      </Section>
    </Screen>
  );
}
