/**
 * Loans. This screen used to list real lenders with rates and approval odds
 * typed into the file. No lender is connected and nothing checks eligibility,
 * so there are no offers to show.
 */
import React from "react";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import {
  Body,
  Heading,
  LinkRow,
  Page,
  Panel,
} from "../../src/components/marketplace/ui";

export default function LoansScreen() {
  return (
    <Page header={<ScreenHeader title="Loans" />}>
      <Body>Tools for judging a loan offer you already have.</Body>

      <Panel title="No loan offers to show">
        <Body>
          Fynvita is not connected to any lender. We cannot show offers, check
          whether you qualify or send an application. Ask lenders for quotes
          directly, then compare them here.
        </Body>
      </Panel>

      <Heading>What you can do here</Heading>
      <LinkRow
        icon="calculator"
        title="Work out a loan quote"
        subtitle="Enter an amount, rate and term to see the payment and interest"
        href="/marketplace/calculators"
      />
      <LinkRow
        icon="git-merge"
        title="Debt consolidation"
        subtitle="What to check before one loan replaces several debts"
        href="/marketplace/consolidation"
      />
      <LinkRow
        icon="school"
        title="Student loans"
        subtitle="Repayment options for federal student loans"
        href="/student-loans"
      />
    </Page>
  );
}
