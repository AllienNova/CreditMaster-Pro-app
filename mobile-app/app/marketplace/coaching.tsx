/** Coaching practices, from GET /api/marketplace/providers. */
import React from "react";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { ProviderDirectory } from "../../src/components/marketplace/ProviderDirectory";
import { Body, GoTo, Page, Panel } from "../../src/components/marketplace/ui";

export default function CoachingScreen() {
  return (
    <Page header={<ScreenHeader title="Credit Coaching" />}>
      <Body>Practices that offer coaching with a person.</Body>
      <ProviderDirectory
        category="coaching"
        loadingLabel="Loading coaching practices"
        empty={
          <Panel title="No coaching practices are listed yet">
            <Body>
              Until one joins, you can put your questions to the AI coach.
            </Body>
            <GoTo label="Open the coach" href="/coach" />
          </Panel>
        }
      />
    </Page>
  );
}
