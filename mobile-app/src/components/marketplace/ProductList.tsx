/** Lists the products in one marketplace category, with who sells each one. */
import React, { useEffect } from "react";
import { sectionFor, useMarketplaceStore } from "../../store/marketplaceStore";
import { featureLines, priceText } from "./product-text";
import { Body, Fact, LoadError, Loading, Panel, SellerLink } from "./ui";

export function ProductList({
  category,
  loadingLabel,
  errorMessage,
  empty,
}: {
  category: string;
  loadingLabel: string;
  errorMessage: string;
  empty: React.ReactNode;
}) {
  const { products, fetchProducts } = useMarketplaceStore();
  const { items, isLoading, error } = sectionFor(products, category);

  useEffect(() => {
    void fetchProducts(category);
  }, [category, fetchProducts]);

  if (isLoading) return <Loading label={loadingLabel} />;
  if (error) {
    return (
      <LoadError
        message={errorMessage}
        onRetry={() => void fetchProducts(category)}
      />
    );
  }
  if (items.length === 0) return <>{empty}</>;

  return (
    <>
      <Body>
        Details come from the sellers. Fynvita has not checked or endorsed them.
      </Body>
      {items.map((product) => {
        const included = featureLines(product.features);
        return (
          <Panel key={product.id} title={product.name}>
            {product.description ? <Body>{product.description}</Body> : null}
            <Fact label="Sold by" value={product.seller.name} />
            <Fact
              label="Price"
              value={priceText(product.price, product.priceType)}
            />
            <Fact
              label="Included"
              value={included.length ? included.join("\n") : "Not stated"}
            />
            <SellerLink
              name={product.seller.name}
              website={product.seller.website}
            />
          </Panel>
        );
      })}
    </>
  );
}
