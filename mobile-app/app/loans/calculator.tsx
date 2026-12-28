/** A fixed monthly payment, worked out from what the person enters. */

import React, { useState } from "react";
import { router } from "expo-router";
import {
  Body,
  ExternalLink,
  Fact,
  formatDollars,
  LinkRow,
  Note,
  NumberField,
  parseAmount,
  Screen,
  ScreenHeader,
  Section,
} from "../../src/components/credit/ScreenKit";

const MONTHS_PER_YEAR = 12;
const PERCENT = 100;
const MAX_YEARS = 50;

interface Repayment {
  monthly: number;
  interest: number;
  total: number;
}

export function fixedRepayment(
  balance: number,
  annualRate: number,
  years: number,
): Repayment {
  const months = years * MONTHS_PER_YEAR;
  const rate = annualRate / PERCENT / MONTHS_PER_YEAR;
  const monthly =
    rate > 0
      ? (balance * rate) / (1 - Math.pow(1 + rate, -months))
      : balance / months;
  const total = monthly * months;
  return { monthly, interest: total - balance, total };
}

export default function LoanCalculatorScreen() {
  const [balance, setBalance] = useState("");
  const [rate, setRate] = useState("");
  const [years, setYears] = useState("");

  const amount = parseAmount(balance);
  const annualRate = parseAmount(rate);
  const term = parseAmount(years);
  const isComplete =
    amount !== null &&
    amount > 0 &&
    annualRate !== null &&
    annualRate <= PERCENT &&
    term !== null &&
    term > 0 &&
    term <= MAX_YEARS;
  const repayment = isComplete
    ? fixedRepayment(amount, annualRate, term)
    : null;

  return (
    <Screen header={<ScreenHeader title="Loan calculator" />}>
      <Body>
        Works out the payment on a loan with a fixed rate and equal payments.
      </Body>
      <Section title="Your loan">
        <NumberField
          label="Balance ($)"
          value={balance}
          onChangeText={setBalance}
        />
        <NumberField
          label="Interest rate (% a year)"
          value={rate}
          onChangeText={setRate}
        />
        <NumberField
          label="Years to repay"
          hint={`Up to ${MAX_YEARS}`}
          value={years}
          onChangeText={setYears}
        />
      </Section>
      {repayment ? (
        <Section title="With what you entered">
          <Fact
            label="Monthly payment"
            value={formatDollars(repayment.monthly)}
          />
          <Fact
            label="Total interest"
            value={formatDollars(repayment.interest)}
          />
          <Fact label="Total paid" value={formatDollars(repayment.total)} />
        </Section>
      ) : (
        <Note>Enter all three to see the payment.</Note>
      )}
      <Section title="Income-driven plans">
        <Body>
          Those depend on your income, your family and when you borrowed, so
          this calculator does not estimate them. The official one does.
        </Body>
        <ExternalLink
          title="Open the official loan simulator"
          url="https://studentaid.gov/loan-simulator/"
        />
        <LinkRow
          title="Student loan guide"
          onPress={() => router.push("/loans/programs")}
        />
      </Section>
    </Screen>
  );
}
