import { redirect } from "next/navigation";

/**
 * This page listed reports nobody had generated. /financial/reports exports
 * the reader's own budgets, bills and spending.
 */
export default function DashboardReportsPage(): never {
  redirect("/financial/reports");
}
