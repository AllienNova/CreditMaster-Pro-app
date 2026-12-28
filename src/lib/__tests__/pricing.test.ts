import { SUBSCRIPTION_PLANS } from "@/lib/payment/stripe-service";
import { addOns, comparisonFeatures, pricingTiers } from "../pricing";

describe("pricingTiers", () => {
  it("should have at least one pricing tier", () => {
    expect(pricingTiers.length).toBeGreaterThan(0);
  });

  it("should have a name, price, and features for each tier", () => {
    pricingTiers.forEach((tier) => {
      expect(tier.name).toBeDefined();
      expect(tier.price).toBeDefined();
      expect(tier.features).toBeDefined();
      expect(Array.isArray(tier.features)).toBe(true);
    });
  });
});

describe("plan copy", () => {
  it("offers nothing the app says is not available", () => {
    const sold = JSON.stringify([
      pricingTiers.map(({ description, features }) => [description, features]),
      comparisonFeatures,
      addOns,
    ]);
    expect(sold).not.toMatch(
      /bureau|Experian|dark-web|live brokerage|private dashboard|family member|PSLF|unlimited dispute|account manager|phone support/i,
    );
  });

  it("promises the same at checkout as on the pricing page", () => {
    expect(SUBSCRIPTION_PLANS).toHaveLength(pricingTiers.length);
    for (const plan of SUBSCRIPTION_PLANS) {
      const tier = pricingTiers.find(({ id }) => id === plan.id);
      expect(plan.features.length).toBeGreaterThan(0);
      expect(plan.features).toEqual(tier?.features);
      expect(plan.price).toBe(tier?.priceNumber);
    }
  });
});
