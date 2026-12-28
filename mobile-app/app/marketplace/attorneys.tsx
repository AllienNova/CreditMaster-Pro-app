/** Consumer-law firms, from GET /api/marketplace/providers. */
import React from "react";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { ProviderDirectory } from "../../src/components/marketplace/ProviderDirectory";
import { Body, Page, Panel } from "../../src/components/marketplace/ui";

export default function AttorneysScreen() {
  return (
    <Page header={<ScreenHeader title="Credit Attorneys" />}>
      <Body>Consumer-law firms.</Body>

      <Panel title="When to talk to an attorney">
        <Body>A bureau or creditor will not fix an error.</Body>
        <Body>A collector is harassing you.</Body>
        <Body>Someone has used your identity.</Body>
        <Body>You are being sued over a debt.</Body>
      </Panel>

      <ProviderDirectory
        category="legal"
        loadingLabel="Loading law firms"
        empty={
          <Panel title="No law firms are listed yet">
            <Body>
              Your state bar association can refer you to a consumer-law
              attorney.
            </Body>
          </Panel>
        }
      />
    </Page>
  );
}
