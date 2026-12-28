import type { Metadata } from "next";
import {
  BODY_CLASS,
  EmptyPanel,
  HEADING_CLASS,
  PageHeader,
  PANEL_CLASS,
} from "@/components/credit/ScreenParts";

export const metadata: Metadata = {
  title: "Dark Web Monitoring",
  description:
    "Dark web monitoring is not available yet. See how to check for leaks yourself.",
};

/**
 * No breach-monitoring provider, route or table exists. This page once listed
 * invented breaches, then kept a banner claiming continuous scans; it must not
 * describe scanning until a provider is connected.
 */
export default function DarkWebMonitoringPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <PageHeader
        title="Dark web monitoring"
        back={{ href: "/identity", label: "identity protection" }}
      >
        We do not check for leaked personal details yet. Here is what you can do
        in the meantime.
      </PageHeader>
      <EmptyPanel
        title="Dark web monitoring is not active"
        actions={[
          {
            href: "/credit-builder/identity-theft",
            label: "Open the identity theft checklist",
          },
          { href: "/credit-builder/freeze", label: "Learn about credit freezes" },
        ]}
      >
        We have not scanned anything for you, so we cannot tell you whether your
        details appear in a leak.
      </EmptyPanel>
      <section className={PANEL_CLASS}>
        <h2 className={HEADING_CLASS}>Check for yourself</h2>
        <p className={`mt-2 ${BODY_CLASS}`}>
          Have I Been Pwned is an independent service that tells you whether an
          email address appears in known data breaches.
        </p>
        <a
          href="https://haveibeenpwned.com/"
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-emerald-700 underline"
        >
          Visit Have I Been Pwned (opens in a new tab)
        </a>
      </section>
    </div>
  );
}
