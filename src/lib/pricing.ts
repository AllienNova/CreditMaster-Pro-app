/**
 * Pricing Module
 *
 * Defines subscription pricing tiers for Fynvita.
 * Integrates with Stripe for payment processing.
 *
 * Plans are metered by monthly AI credits (src/lib/credits/credit-costs.ts);
 * every plan includes the same tools.
 * - Free: 500 credits
 * - Standard ($29.99/mo): 5,000 credits (3% annual discount)
 * - Pro ($99.99/mo): 15,000 credits (8% annual discount)
 * - Family Duo ($159.99/mo): 2 members + all Pro features (18% annual discount)
 * - Family ($199.99/mo): 3 members + all Pro features (18% annual discount)
 * - Family Plus ($399.99/mo): 5 members + premium perks (18% annual discount)
 *
 * @module pricing
 */

import { CREDIT_COSTS, ADDON_BUNDLES, CREDIT_PACKS } from "@/lib/credits/credit-costs";

/**
 * Represents a subscription pricing tier
 * @interface PricingTier
 */
export interface PricingTier {
  /** Unique identifier for the tier (e.g., 'free', 'standard', 'pro', 'family') */
  id: string;
  /** Display name of the tier */
  name: string;
  /** Price as a string for display (e.g., '29.99') */
  price: string;
  /** Numeric price value for calculations */
  priceNumber: number;
  /** Annual price (discount varies by tier: 3%, 8% or 18%) */
  annualPrice: number;
  /** Price suffix for display (e.g., '/month') */
  priceSuffix: string;
  /** Stripe Price ID for checkout integration */
  priceId: string;
  /** Stripe Annual Price ID for checkout integration */
  annualPriceId: string;
  /** Short description of the tier */
  description: string;
  /** List of features included in this tier */
  features: string[];
  /** Features NOT included (for comparison) */
  excludedFeatures?: string[];
  /** Whether this tier is highlighted as popular */
  popular?: boolean;
  /** Badge text (e.g., "Most Popular", "Best Value") */
  badge?: string;
  /** Call to action text */
  cta: string;
  /** Monthly credit allowance for the credit system */
  creditsPerMonth: number;
  /** Feature limits */
  limits: {
    disputes: number | "unlimited";
    linkedAccounts: number | "unlimited";
    users: number;
    aiChatMessages: number | "unlimited";
    portfolioHoldings: number | "unlimited";
  };
}

/**
 * Feature add-ons available for purchase
 */
export interface AddOn {
  id: string;
  name: string;
  description: string;
  price: number;
  priceId: string;
  availableFor: string[]; // Which tiers can purchase this add-on
  /** One-time purchase (credit pack) rather than a monthly add-on. */
  oneTime?: boolean;
}

/**
 * What a plan's monthly credits buy, in the units people think in.
 * Derived from CREDIT_COSTS (src/lib/credits/credit-costs.ts) so the copy can
 * never drift from what the credit ledger actually charges.
 */

export function creditAllowanceSummary(credits: number): string {
  const chats = Math.floor(credits / CREDIT_COSTS.chat_message);
  const letters = Math.floor(credits / CREDIT_COSTS.dispute_letter_single);
  return `${credits.toLocaleString("en-US")} AI credits/mo — about ${chats.toLocaleString("en-US")} coach messages or ${letters.toLocaleString("en-US")} dispute letters`;
}

/**
 * Shared honesty notes rendered with the plans. Usage is metered by credits
 * (not by per-feature caps), member sharing is not built yet, and checkout
 * starts billing immediately (no trial — see FND-021).
 */
export const PLAN_NOTES = {
  credits:
    "Every plan includes the same tools. Plans differ in how many AI credits you get each month; when you run out you can buy a credit pack or wait for the monthly reset.",
  bureaus:
    "Credit monitoring covers all three bureaus: Experian, Equifax and TransUnion.",
  family:
    "Family plans: invite members from Settings; each member gets their own private dashboard plus shared goals.",
} as const;

/**
 * Available subscription pricing tiers.
 *
 * Copy rule: only describe what the product does today. Tiers are metered by
 * credits (CREDIT_COSTS), not by per-feature limits, so plans are described by
 * their allowance rather than by "unlimited" features.
 *
 * @constant
 */
export const pricingTiers: PricingTier[] = [
  {
    id: "free",
    name: "Free",
    price: "0",
    priceNumber: 0,
    annualPrice: 0,
    priceSuffix: "/month",
    priceId: "price_free",
    annualPriceId: "price_free",
    description: "Track your credit and money, and try every AI tool",
    cta: "Get Started Free",
    popular: false,
    creditsPerMonth: 500,
    limits: {
      disputes: 10,
      linkedAccounts: "unlimited",
      users: 1,
      aiChatMessages: 33,
      portfolioHoldings: "unlimited",
    },
    features: [
      creditAllowanceSummary(500),
      "Credit monitoring from all 3 bureaus",
      "Budgets, bills, goals & spending insights",
      "Link bank accounts securely with Plaid",
      "Credit builder tools & score simulator",
      "Investment tracking & paper trading",
      "Student loan and tax tools",
      "Email support",
    ],
  },
  {
    id: "standard",
    name: "Standard",
    price: "29.99",
    priceNumber: 29.99,
    annualPrice: 349.08, // $29.99 * 12 * 0.97 = 3% off
    priceSuffix: "/month",
    priceId:
      process.env.NEXT_PUBLIC_STRIPE_STANDARD_PRICE_ID || "price_standard",
    annualPriceId:
      process.env.NEXT_PUBLIC_STRIPE_STANDARD_ANNUAL_PRICE_ID ||
      "price_standard_annual",
    description: "For working through your credit report and budget",
    cta: "Choose Standard",
    popular: false,
    creditsPerMonth: 5000,
    limits: {
      disputes: 100,
      linkedAccounts: "unlimited",
      users: 1,
      aiChatMessages: 333,
      portfolioHoldings: "unlimited",
    },
    features: [
      "Everything in Free, plus:",
      creditAllowanceSummary(5000),
      "AI dispute letters you review and mail",
      "Goodwill, pay-for-delete & inquiry letters",
      "AI budgeting and debt payoff plans",
      "Bill negotiation scripts",
    ],
  },
  {
    id: "pro",
    name: "Pro",
    price: "99.99",
    priceNumber: 99.99,
    annualPrice: 1103.89, // $99.99 * 12 * 0.92 = 8% off
    priceSuffix: "/month",
    priceId: process.env.NEXT_PUBLIC_STRIPE_PRO_PRICE_ID || "price_pro",
    annualPriceId:
      process.env.NEXT_PUBLIC_STRIPE_PRO_ANNUAL_PRICE_ID || "price_pro_annual",
    description: "For heavy use of the AI coach, analysis and trading lab",
    cta: "Choose Pro",
    popular: true,
    badge: "Recommended",
    creditsPerMonth: 15000,
    limits: {
      disputes: 300,
      linkedAccounts: "unlimited",
      users: 1,
      aiChatMessages: 1000,
      portfolioHoldings: "unlimited",
    },
    features: [
      "Everything in Standard, plus:",
      creditAllowanceSummary(15000),
      "AI trading signals, backtests & live brokerage trading",
      "Portfolio analytics & risk assessment",
      "Student loan strategy agent (PSLF & IDR)",
      "Tax scenarios & tax-loss harvesting insights",
    ],
  },
  {
    id: "family-duo",
    name: "Family Duo",
    price: "159.99",
    priceNumber: 159.99,
    annualPrice: 1574.14, // $159.99 * 12 * 0.82 = 18% off
    priceSuffix: "/month",
    priceId:
      process.env.NEXT_PUBLIC_STRIPE_FAMILY_DUO_PRICE_ID || "price_family_duo",
    annualPriceId:
      process.env.NEXT_PUBLIC_STRIPE_FAMILY_DUO_ANNUAL_PRICE_ID ||
      "price_family_duo_annual",
    description: "For two people managing money together",
    cta: "Choose Family Duo",
    popular: false,
    creditsPerMonth: 25000,
    limits: {
      disputes: 500,
      linkedAccounts: "unlimited",
      users: 2,
      aiChatMessages: 1666,
      portfolioHoldings: "unlimited",
    },
    features: [
      "Everything in Pro, plus:",
      creditAllowanceSummary(25000),
      "Up to 2 members, each with a private dashboard",
      "Shared goals & family dashboard",
    ],
  },
  {
    id: "family",
    name: "Family",
    price: "199.99",
    priceNumber: 199.99,
    annualPrice: 1967.9, // $199.99 * 12 * 0.82 = 18% off
    priceSuffix: "/month",
    priceId: process.env.NEXT_PUBLIC_STRIPE_FAMILY_PRICE_ID || "price_family",
    annualPriceId:
      process.env.NEXT_PUBLIC_STRIPE_FAMILY_ANNUAL_PRICE_ID ||
      "price_family_annual",
    description: "For households of up to three",
    cta: "Choose Family",
    popular: false,
    creditsPerMonth: 35000,
    limits: {
      disputes: 700,
      linkedAccounts: "unlimited",
      users: 3,
      aiChatMessages: 2333,
      portfolioHoldings: "unlimited",
    },
    features: [
      "Everything in Pro, plus:",
      creditAllowanceSummary(35000),
      "Up to 3 members, each with a private dashboard",
      "Shared goals & family dashboard",
    ],
  },
  {
    id: "family-plus",
    name: "Family Plus",
    price: "399.99",
    priceNumber: 399.99,
    annualPrice: 3935.9, // $399.99 * 12 * 0.82 = 18% off
    priceSuffix: "/month",
    priceId:
      process.env.NEXT_PUBLIC_STRIPE_FAMILY_PLUS_PRICE_ID ||
      "price_family_plus",
    annualPriceId:
      process.env.NEXT_PUBLIC_STRIPE_FAMILY_PLUS_ANNUAL_PRICE_ID ||
      "price_family_plus_annual",
    description: "For larger households",
    cta: "Choose Family Plus",
    popular: false,
    badge: "Best Value",
    creditsPerMonth: 50000,
    limits: {
      disputes: 1000,
      linkedAccounts: "unlimited",
      users: 5,
      aiChatMessages: 3333,
      portfolioHoldings: "unlimited",
    },
    features: [
      "Everything in Pro, plus:",
      creditAllowanceSummary(50000),
      "Up to 5 members, each with a private dashboard",
      "Shared goals & family dashboard",
    ],
  },
];

/**
 * Plans not yet open for purchase. Empty at launch: every plan is available.
 * Add a plan id here to show it as "Coming soon" across the site and block it
 * in the in-app plan picker.
 */
export const COMING_SOON_PLANS = new Set<string>([]);

/**
 * Add-ons that can actually be bought (api/addons/subscribe → ADDON_BUNDLES)
 * plus one-off credit packs. The previous list advertised products with no
 * backend (identity monitoring with "$1M insurance", a 3-bureau report bundle,
 * a 1-hour support desk).
 */
export const addOns: AddOn[] = [
  ...ADDON_BUNDLES.map((b) => ({
    id: b.type,
    name: b.name,
    description: `${b.description} (+${b.creditsPerPeriod.toLocaleString("en-US")} credits/mo)`,
    price: b.priceUsd,
    priceId: `addon_${b.type}`,
    availableFor: ["free", "standard", "pro", "family-duo", "family", "family-plus"],
  })),
  ...CREDIT_PACKS.map((p) => ({
    id: `pack_${p.type}`,
    name: `${p.credits.toLocaleString("en-US")} credit pack`,
    description: "One-time top-up of AI credits.",
    price: p.priceUsd,
    priceId: `pack_${p.type}`,
    oneTime: true,
    availableFor: ["free", "standard", "pro", "family-duo", "family", "family-plus"],
  })),
];

/**
 * Comparison table. Rows describe what each plan gets today; tools available
 * on every plan are listed once with ✓ across.
 */
const ALL = {
  free: true,
  standard: true,
  pro: true,
  familyDuo: true,
  family: true,
  familyPlus: true,
};

export const comparisonFeatures = [
  {
    category: "Your allowance",
    features: [
      {
        name: "AI credits per month",
        free: "500",
        standard: "5,000",
        pro: "15,000",
        familyDuo: "25,000",
        family: "35,000",
        familyPlus: "50,000",
      },
      {
        name: "≈ AI coach messages",
        free: "~33",
        standard: "~333",
        pro: "~1,000",
        familyDuo: "~1,666",
        family: "~2,333",
        familyPlus: "~3,333",
      },
      {
        name: "≈ AI dispute letters",
        free: "~10",
        standard: "~100",
        pro: "~300",
        familyDuo: "~500",
        family: "~700",
        familyPlus: "~1,000",
      },
      {
        name: "Members",
        free: "1",
        standard: "1",
        pro: "1",
        familyDuo: "2",
        family: "3",
        familyPlus: "5",
      },
    ],
  },
  {
    category: "Credit",
    features: [
      { name: "Experian, Equifax & TransUnion monitoring", ...ALL },
      { name: "Identity & dark-web monitoring", ...ALL },
      { name: "Dispute, goodwill & pay-for-delete letters", ...ALL },
      { name: "Credit builder tools & score simulator", ...ALL },
    ],
  },
  {
    category: "Money",
    features: [
      { name: "Bank linking with Plaid", ...ALL },
      { name: "Budgets, bills, goals & cash flow", ...ALL },
      { name: "Debt payoff plans", ...ALL },
      { name: "Bill negotiation scripts", ...ALL },
    ],
  },
  {
    category: "Investing",
    features: [
      { name: "Portfolio & watchlist tracking", ...ALL },
      { name: "Paper trading & strategy backtests", ...ALL },
      { name: "Live brokerage trading & fractional shares", ...ALL },
    ],
  },
  {
    category: "Loans & tax",
    features: [
      { name: "Student loan agent (PSLF, IDR)", ...ALL },
      { name: "Tax calendar, documents & scenarios", ...ALL },
    ],
  },
];

/**
 * Competitor comparison data — factual and limited to what Fynvita does
 * today. (Not rendered at present.)
 */
export const competitorComparison = {
  fynvita: {
    name: "Fynvita Pro",
    price: "$99.99/mo",
    creditBureaus: "All 3 (Experian, Equifax, TransUnion)",
    aiDisputes: "AI letters you send yourself",
    billNegotiation: "Scripts you use yourself",
    investmentTools: "Tracking, analysis, paper & live trading",
    studentLoans: "PSLF & IDR strategy agent",
    hiddenFees: "None",
  },
};

/**
 * Get a pricing tier by ID
 */
export function getPricingTier(id: string): PricingTier | undefined {
  return pricingTiers.find((tier) => tier.id === id);
}

/**
 * Get the popular/recommended tier
 */
export function getPopularTier(): PricingTier | undefined {
  return pricingTiers.find((tier) => tier.popular);
}

/**
 * Calculate annual savings for a tier
 */
export function getAnnualSavings(tier: PricingTier): number {
  const monthlyAnnual = tier.priceNumber * 12;
  return monthlyAnnual - tier.annualPrice;
}

/**
 * Format price for display
 */
export function formatPrice(price: number): string {
  if (price === 0) return "Free";
  return `$${price.toFixed(2)}`;
}
