import type { ReactNode } from "react";
import MarketplaceNav from "@/components/marketplace/MarketplaceNav";

/** Section links above every marketplace page. The app shell supplies the rest. */
export default function MarketplaceLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <div className="space-y-6 p-4 sm:p-6 lg:p-8">
      <MarketplaceNav />
      {children}
    </div>
  );
}
