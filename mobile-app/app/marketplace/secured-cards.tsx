/**
 * Secured cards: what to check. No issuer sends Fynvita its terms, so no card
 * is listed. The web app's table comes from terms typed into
 * credit-builder-service.ts with no date, which is why it is not shown here.
 */
import React from "react";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { SOURCES } from "../../src/components/marketplace/sources";
import {
  Body,
  Page,
  Panel,
  Point,
  WebLink,
} from "../../src/components/marketplace/ui";

export default function SecuredCardsScreen() {
  return (
    <Page header={<ScreenHeader title="Secured Cards" />}>
      <Body>
        With a secured card you put down a deposit, usually equal to your credit
        limit.
      </Body>

      <Panel title="No secured cards to compare yet">
        <Body>
          Fynvita is not connected to any card issuer. We cannot show current
          terms, check whether you qualify or send an application.
        </Body>
      </Panel>

      <Panel title="Ask the issuer first">
        <Point title="Does it report to the credit bureaus?">
          A card can only help you build a credit record if the issuer reports
          your payments.
        </Point>
        <Point title="What does it cost?">
          Fees and interest rates can be high on secured cards. Look at the
          yearly fee and the rate on any balance you carry.
        </Point>
        <Point title="How do you get the deposit back?">
          Ask when it is returned, and what could be taken out of it.
        </Point>
        <WebLink url={SOURCES.cfpbRebuilding} label="Read the CFPB guidance" />
      </Panel>
    </Page>
  );
}
