import type { Metadata } from "next";

export const metadata: Metadata = {
  title: {
    template: "%s | Recommendations | Fynvita",
    default: "Recommendations | Fynvita",
  },
  description:
    "Suggestions worked out from your budgets, goals, bills and accounts.",
};

export default function RecommendationsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {children}
    </div>
  );
}
