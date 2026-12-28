/**
 * How to read your own credit report. Fynvita has no service that reads one,
 * so nothing here offers to and nothing is requested.
 */
import React from "react";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { SOURCES } from "../../src/components/marketplace/sources";
import {
  Body,
  GoTo,
  Page,
  Panel,
  Point,
  WebLink,
} from "../../src/components/marketplace/ui";

export default function AnalysisScreen() {
  return (
    <Page header={<ScreenHeader title="Credit Analysis" />}>
      <Body>
        Fynvita cannot read a credit report yet, so please do not send one. You
        can check it yourself.
      </Body>

      <Panel title="Check your report in three steps">
        <Point title="1. Get your free reports">
          AnnualCreditReport.com is the only website authorized to fill orders
          for the free annual reports. You can check each bureau there once a
          week.
        </Point>
        <WebLink
          url={SOURCES.annualCreditReport}
          label="Go to AnnualCreditReport.com"
        />
        <Point title="2. Look for mistakes">
          Accounts you do not recognize, balances that are wrong, and payments
          marked late that you made on time.
        </Point>
        <Point title="3. Dispute what is wrong">
          Disputing a mistake is free. Fynvita can help you write the letter.
        </Point>
        <GoTo label="Draft a dispute letter" href="/dispute/create" />
      </Panel>

      <WebLink url={SOURCES.ftcFreeReports} label="Read the FTC guidance" />
    </Page>
  );
}
