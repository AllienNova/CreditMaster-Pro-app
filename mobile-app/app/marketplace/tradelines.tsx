/**
 * Tradelines, from GET /api/marketplace/tradelines.
 *
 * The rows carry an `estimatedScoreImpact`. Nobody computes it, so it is not
 * read. Nothing can be bought here: the only way on is the seller's own site.
 */
import React, { useEffect } from "react";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import {
  formatMoney,
  formatMonths,
} from "../../src/components/marketplace/loan-math";
import {
  Body,
  Fact,
  LoadError,
  Loading,
  Page,
  Panel,
  SellerLink,
} from "../../src/components/marketplace/ui";
import { useMarketplaceStore } from "../../src/store/marketplaceStore";

const NOT_STATED = "Not stated";

export default function TradelinesScreen() {
  const { tradelines, fetchTradelines } = useMarketplaceStore();
  const { items, isLoading, error } = tradelines;

  useEffect(() => {
    void fetchTradelines();
  }, [fetchTradelines]);

  return (
    <Page header={<ScreenHeader title="Tradelines" />}>
      <Body>
        A tradeline here is a paid place as an authorized user on someone
        else&apos;s credit card.
      </Body>

      <Panel title="Weigh this up first">
        <Body>
          Nobody can tell you in advance what it would do to your score. It may
          do nothing.
        </Body>
        <Body>
          If the card holder pays late or runs up the balance, that may show on
          your report too.
        </Body>
        <Body>
          Fynvita does not sell these accounts and has not checked the sellers.
          Think hard before you give one your Social Security number.
        </Body>
      </Panel>

      {isLoading ? (
        <Loading label="Loading tradelines" />
      ) : error ? (
        <LoadError
          message="We could not load the tradelines, so we cannot say what is for sale."
          onRetry={() => void fetchTradelines()}
        />
      ) : items.length === 0 ? (
        <Panel title="No tradelines are listed yet">
          <Body>
            When a seller joins the marketplace, its accounts appear here.
          </Body>
        </Panel>
      ) : (
        items.map((line) => (
          <Panel key={line.id} title={`Sold by ${line.seller.name}`}>
            {line.available ? null : <Body>Sold out</Body>}
            <Fact
              label="Price"
              value={line.price === null ? NOT_STATED : formatMoney(line.price)}
            />
            <Fact
              label="Credit limit"
              value={
                line.creditLimit === null
                  ? NOT_STATED
                  : formatMoney(line.creditLimit)
              }
            />
            <Fact
              label="Account age"
              value={
                line.ageMonths === null
                  ? NOT_STATED
                  : formatMonths(line.ageMonths)
              }
            />
            <Fact
              label="Utilization"
              value={
                line.utilization === null ? NOT_STATED : `${line.utilization}%`
              }
            />
            <Fact
              label="Seller says it reports to"
              value={line.bureausReporting.join(", ") || NOT_STATED}
            />
            <SellerLink name={line.seller.name} website={line.seller.website} />
          </Panel>
        ))
      )}
    </Page>
  );
}
