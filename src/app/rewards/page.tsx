import type { Metadata } from "next";
import { GamifiedDashboard } from "@/components/gamification";

export const metadata: Metadata = { title: "Rewards | Fynvita" };

export default function RewardsPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <h1 className="mb-6 text-2xl font-bold text-gray-900 dark:text-white">
        Rewards
      </h1>
      <GamifiedDashboard />
    </div>
  );
}
