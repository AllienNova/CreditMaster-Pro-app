import { EmptyPanel, PageHeader } from "@/components/credit/ScreenParts";

export const metadata = { title: "Checkout not finished | Fynvita" };

/** Where Stripe Checkout sends a reader who leaves without paying. */
export default function PaymentCancelPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
      <PageHeader title="Checkout not finished" />
      <EmptyPanel
        title="Your plan has not changed"
        actions={[
          { href: "/pricing", label: "See plans" },
          { href: "/dashboard", label: "Go to dashboard" },
        ]}
      >
        Nothing is charged until you finish checkout. You can go back to it at any time.
      </EmptyPanel>
    </div>
  );
}
