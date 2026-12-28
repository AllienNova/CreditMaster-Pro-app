/** The marketplace's pages: used by the overview and by the section nav. */
export interface MarketplaceSection {
  name: string;
  href: string;
  icon: string;
  description: string;
  /** "tool" works today; "listing" depends on providers having joined. */
  kind: "tool" | "listing";
}

export const MARKETPLACE_SECTIONS: readonly MarketplaceSection[] = [
  {
    name: "Calculators",
    href: "/marketplace/calculators",
    icon: "calculator",
    description: "Loan, payoff, utilization, mortgage and savings math.",
    kind: "tool",
  },
  {
    name: "Auto loans",
    href: "/marketplace/auto-loans",
    icon: "truck",
    description: "See what a car costs per month at the rate you were quoted.",
    kind: "tool",
  },
  {
    name: "Auto insurance",
    href: "/marketplace/auto-insurance",
    icon: "shield",
    description: "What each type of cover pays for, and what affects the price.",
    kind: "tool",
  },
  {
    name: "Builder loans",
    href: "/marketplace/loans",
    icon: "banknotes",
    description: "Work out what a credit-builder loan would cost you.",
    kind: "tool",
  },
  {
    name: "Secured cards",
    href: "/credit-builder/secured-card",
    icon: "credit-card",
    description: "See what a card would need up front before you apply.",
    kind: "tool",
  },
  {
    name: "Community",
    href: "/marketplace/community",
    icon: "users",
    description: "Join a challenge with other members.",
    kind: "tool",
  },
  {
    name: "Credit monitoring",
    href: "/marketplace/monitoring",
    icon: "bell",
    description: "Scores on your account, and monitoring services on offer.",
    kind: "listing",
  },
  {
    name: "Tradelines",
    href: "/marketplace/tradelines",
    icon: "users",
    description: "Authorized-user accounts for sale, and what to weigh first.",
    kind: "listing",
  },
  {
    name: "Credit repair services",
    href: "/marketplace/services",
    icon: "wrench",
    description: "Companies that offer credit repair.",
    kind: "listing",
  },
  {
    name: "Courses",
    href: "/marketplace/education",
    icon: "academic-cap",
    description: "Credit and money courses from outside providers.",
    kind: "listing",
  },
  {
    name: "Debt consolidation",
    href: "/marketplace/consolidation",
    icon: "arrow-path",
    description: "Loans that combine several debts into one payment.",
    kind: "listing",
  },
  {
    name: "Attorneys",
    href: "/marketplace/attorneys",
    icon: "scale",
    description: "Consumer-law firms.",
    kind: "listing",
  },
  {
    name: "Coaching",
    href: "/marketplace/coaching",
    icon: "user",
    description: "Financial coaching practices.",
    kind: "listing",
  },
];
