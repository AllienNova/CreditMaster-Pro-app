/** Credit repair companies, from GET /api/marketplace/providers. */
import React from "react";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { ProviderDirectory } from "../../src/components/marketplace/ProviderDirectory";
import { SOURCES } from "../../src/components/marketplace/sources";
import {
  Body,
  GoTo,
  Page,
  Panel,
  WebLink,
} from "../../src/components/marketplace/ui";

export default function ServicesScreen() {
  return (
    <Page header={<ScreenHeader title="Credit Services" />}>
      <Body>Companies that offer to dispute errors on your credit report.</Body>

      <Panel title="Before you pay anyone">
        <Body>Disputing a mistake on your report yourself is free.</Body>
        <Body>
          No company can legally remove information that is accurate and current.
        </Body>
        <Body>
          It is illegal for a credit repair company to charge you before it helps
          you.
        </Body>
        <WebLink
          url={SOURCES.ftcFixingCredit}
          label="Read the FTC guidance"
        />
      </Panel>

      <ProviderDirectory
        category="credit_repair"
        loadingLabel="Loading credit repair services"
        empty={
          <Panel title="No credit repair services are listed yet">
            <Body>
              You can write your own dispute letter in Fynvita instead.
            </Body>
            <GoTo label="Draft a dispute letter" href="/dispute/create" />
          </Panel>
        }
      />
    </Page>
  );
}
