/**
 * Lists the companies in one marketplace category.
 *
 * It shows what a company says about itself and nothing else. The marketplace
 * table also holds ratings, BBB grades and a verified flag, but no code
 * computes them, so they are not shown.
 */
import React, { useEffect } from "react";
import { sectionFor, useMarketplaceStore } from "../../store/marketplaceStore";
import { Body, LoadError, Loading, Panel, SellerLink } from "./ui";

export function ProviderDirectory({
  category,
  loadingLabel,
  empty,
}: {
  category: string;
  loadingLabel: string;
  /** Shown when no company is listed. */
  empty: React.ReactNode;
}) {
  const { providers, fetchProviders } = useMarketplaceStore();
  const { items, isLoading, error } = sectionFor(providers, category);

  useEffect(() => {
    void fetchProviders(category);
  }, [category, fetchProviders]);

  if (isLoading) return <Loading label={loadingLabel} />;
  if (error) {
    return (
      <LoadError
        message="We could not load the list, so we cannot say who is on it."
        onRetry={() => void fetchProviders(category)}
      />
    );
  }
  if (items.length === 0) return <>{empty}</>;

  return (
    <>
      <Body>
        Descriptions come from the companies. Fynvita has not checked or
        endorsed them.
      </Body>
      {items.map((company) => (
        <Panel key={company.id} title={company.name}>
          {company.description ? <Body>{company.description}</Body> : null}
          <SellerLink name={company.name} website={company.website} />
        </Panel>
      ))}
    </>
  );
}
