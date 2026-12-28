import {
  CreditScoreSimulator,
  MortgageReadinessScore,
  PSLFTracker,
} from "@/components/persona";
import { PageHeader } from "@/components/credit/ScreenParts";

export const metadata = {
  title: "Planning Tools - Fynvita",
  description:
    "Work out a home purchase, a loan forgiveness count or a credit change from your own figures.",
};

export default function PersonaFeaturesPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <PageHeader title="Planning tools">
        Three tools that work from the figures you enter. Nothing here is saved.
      </PageHeader>
      <MortgageReadinessScore />
      <PSLFTracker />
      <CreditScoreSimulator />
    </div>
  );
}
