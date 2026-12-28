/** Checks a secured card offer against the figures the person enters. */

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
  "You pay a refundable deposit, and it often sets your credit limit.",
  "You still get a bill. The deposit does not pay it for you.",
  "Paying on time and keeping the balance low can help your credit.",
  "Missed payments can hurt your credit and may cost you the deposit.",
];

const QUESTIONS = [
  "Which credit bureaus do you report to?",
  "When and how do I get my deposit back?",
  "Can the card become a regular card later?",
  "What are the APR, the annual fee and any other fees?",
];

export default function SecuredCardScreen() {
  const [depositText, setDeposit] = useState("");
  const [limitText, setLimit] = useState("");
  const [feeText, setFee] = useState("");
  const [spendText, setSpend] = useState("");

  const deposit = parseAmount(depositText);
  const limit = parseAmount(limitText);
  const spend = parseAmount(spendText);
  const upFront = deposit ? deposit + (parseAmount(feeText) ?? 0) : null;
  const share =
    limit && spend !== null ? Math.round((spend / limit) * 100) : null;

  return (
    <Screen header={<ScreenHeader title="Secured cards" />}>
      <Section title="Check an offer">
        <Body>
          Use the terms from a card you are considering. Nothing is saved.
        </Body>
        <NumberField
          label="Deposit ($)"
          value={depositText}
          onChangeText={setDeposit}
        />
        <NumberField
          label="Credit limit ($)"
          value={limitText}
          onChangeText={setLimit}
        />
        <NumberField
          label="Annual fee ($)"
          value={feeText}
          onChangeText={setFee}
        />
        <NumberField
          label="What you plan to charge each month ($)"
          value={spendText}
          onChangeText={setSpend}
        />
        {upFront === null && share === null ? (
          <Note>Enter a deposit, or a limit and a monthly amount.</Note>
        ) : null}
        {upFront !== null ? (
          <Result>
            {`You would need ${formatDollars(upFront)} to start: the deposit plus the first annual fee.`}
          </Result>
        ) : null}
        {share !== null ? (
          <Result>
            {`Your balance would be ${share}% of the limit before you pay it off.`}
          </Result>
        ) : null}
      </Section>
      <Section title="How it works">
        <BulletList items={HOW_IT_WORKS} />
      </Section>
      <Section title="Ask the card issuer">
        <BulletList items={QUESTIONS} />
      </Section>
    </Screen>
  );
}
