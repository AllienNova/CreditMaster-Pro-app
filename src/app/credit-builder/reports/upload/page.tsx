/**
 * Report upload is not built: POST /api/credit-report/analyze answers 501.
 * This page used to fake a progress bar and return a score of 678.
 */

import { EmptyPanel, PageHeader } from "@/components/credit/ScreenParts";

export const metadata = { title: "Upload a credit report | Fynvita" };

export default function UploadCreditReportPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader
        title="Upload a credit report"
        back={{ href: "/credit-builder", label: "Credit Builder" }}
      />
      <EmptyPanel
        title="Report upload is not available yet"
        actions={[
          { href: "/credit-reports", label: "Go to credit reports" },
          { href: "/disputes", label: "Go to disputes" },
        ]}
      >
        We cannot read an uploaded report yet. Your credit reports page shows
        any reports already on your account.
      </EmptyPanel>
    </div>
  );
}
