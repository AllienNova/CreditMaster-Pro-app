import type { ReactNode } from "react";
import { Disclosure } from "@/components/compliance/Disclosure";

// Every page in /invest carries the investing disclosure (see Disclosure.tsx).
// The note sits after the page's own <main>, and role="note" is not a
// landmark, so it needs a named region around it.
export default function InvestLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <section aria-label="Investing disclosure">
        <Disclosure variant="investing" />
      </section>
    </>
  );
}
