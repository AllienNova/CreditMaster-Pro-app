/**
 * Credit cards. This screen used to list real cards with rates, bonuses and
 * approval odds typed into the file. No issuer is connected, so there is
 * nothing to recommend. It says so and explains what to compare.
 */
import React from "react";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import {
  Body,
  GoTo,
  Page,
  Panel,
  Point,
} from "../../src/components/marketplace/ui";

export default function CreditCardsScreen() {
  return (
    <Page header={<ScreenHeader title="Credit Cards" />}>
      <Body>What to compare before you apply.</Body>

      <Panel title="No card offers to show">
        <Body>
          Fynvita is not connected to any card issuer. We cannot match you to a
          card, check whether you qualify or send an application.
        </Body>
        <GoTo
          label="Read about secured cards"
          href="/marketplace/secured-cards"
        />
      </Panel>

      <Panel title="Check these four things">
        <Point title="The purchase APR">
          This is what you pay on any balance you carry past the due date. It
          matters more than rewards if you do not pay in full each month.
        </Point>
        <Point title="The fees">
          Look for the annual fee, balance transfer fee, late fee and foreign
          transaction fee in the card&apos;s rates and fees table.
        </Point>
        <Point title="When an introductory rate ends">
          Note the end date and the rate that applies after it.
        </Point>
        <Point title="How the application is checked">
          Ask whether the issuer offers prequalification with a soft check. A
          full application usually means a hard inquiry on your credit report.
        </Point>
      </Panel>
    </Page>
  );
}
