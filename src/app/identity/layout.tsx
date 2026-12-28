import type { Metadata } from "next";

export const metadata: Metadata = {
  title: {
    template: "%s | Identity Protection | Fynvita",
    default: "Identity Protection | Fynvita",
  },
  description:
    "What to do if your personal details are stolen, and where to check for leaks.",
};

export default function IdentityLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
