/**
 * Debt consolidation. The only server source for loan offers
 * (/api/affiliate/offers) has no lender behind it and always sends an empty
 * list, so this screen says that instead of asking.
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

export default function ConsolidationScreen() {
  return (
    <Page header={<ScreenHeader title="Debt Consolidation" />}>
      <Body>
        One loan that replaces several debts. It costs less only if its rate and
        fees are lower than what you pay now.
      </Body>

      <Panel title="No consolidation offers available">
        <Body>
          Fynvita is not connected to a lending partner yet, so there are no
          rates to compare.
        </Body>
        <GoTo
          label="Compare payoff costs yourself"
          href="/marketplace/calculators"
        />
      </Panel>

      <Panel title="Check before you sign">
        <Point title="Does the low rate last?">
          Some low rates are teaser rates that end after a set time.
        </Point>
        <Point title="What is the total cost?">
          A lower monthly payment over a longer time can cost more overall. Add
          any transfer fee or closing cost.
        </Point>
        <Point title="Is your home on the line?">
          With a home equity loan, you could lose your home if you do not pay it
          back.
        </Point>
        <WebLink
          url={SOURCES.cfpbConsolidation}
          label="Read the CFPB guidance"
        />
      </Panel>
    </Page>
  );
}
