/** Monitoring products, from GET /api/marketplace/products. */
import React from "react";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { ProductList } from "../../src/components/marketplace/ProductList";
import { SOURCES } from "../../src/components/marketplace/sources";
import {
  Body,
  Page,
  Panel,
  WebLink,
} from "../../src/components/marketplace/ui";

export default function MonitoringServicesScreen() {
  return (
    <Page header={<ScreenHeader title="Monitoring Services" />}>
      <Body>
        Fynvita is not connected to the credit bureaus, so it does not watch your
        reports for changes. These are outside products that say they do.
      </Body>
      <ProductList
        category="monitoring"
        loadingLabel="Loading monitoring services"
        errorMessage="We could not load monitoring services."
        empty={
          <Panel title="No monitoring services are listed yet">
            <Body>There are no monitoring products to compare right now.</Body>
          </Panel>
        }
      />
      <Panel title="Check your own reports">
        <Body>
          You can check your report from each bureau once a week for free at
          AnnualCreditReport.com.
        </Body>
        <WebLink
          url={SOURCES.ftcFreeReports}
          label="Read how free reports work"
        />
      </Panel>
    </Page>
  );
}
