/**
 * Credit monitoring inside the dashboard. Same component and same source
 * (GET /api/credit-monitoring) as /credit-monitoring.
 */

import CreditMonitoringDashboard from "@/components/credit-monitoring/CreditMonitoringDashboard";
import { PageHeader } from "@/components/credit/ScreenParts";

export const metadata = { title: "Credit monitoring | Fynvita" };

export default function DashboardMonitoringPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader title="Credit monitoring">
        The scores and alerts on your account.
      </PageHeader>
      <CreditMonitoringDashboard />
    </div>
  );
}
