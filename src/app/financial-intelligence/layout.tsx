import type { Metadata } from "next";
import { Disclosure } from "@/components/compliance/Disclosure";

export const metadata: Metadata = {
  title: {
    template: "%s | Financial Intelligence | Fynvita",
    default: "Financial Intelligence | Fynvita",
  },
  description:
    "Your net worth, credit score, budget and spending in one place.",
};

export default function FinancialIntelligenceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      {children}
      <Disclosure variant="advice" />
    </>
  );
}
