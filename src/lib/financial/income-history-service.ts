import { getServiceRoleClient } from "@/lib/supabase/service-role";
import {
  IncomeHistoryMonths,
  IncomeHistoryTransaction,
  incomeHistoryWindow,
  summarizeIncomeHistory,
} from "@/lib/financial/income-history";

const PAGE_SIZE = 1000;

export async function getIncomeHistory(
  userId: string,
  months: IncomeHistoryMonths,
  now = new Date(),
) {
  if (!userId) throw new Error("User is required");
  const { startDate, endDateExclusive } = incomeHistoryWindow(months, now);
  const transactions: IncomeHistoryTransaction[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await getServiceRoleClient()
      .from("transactions")
      .select("date,amount,name,merchant_name,category,is_pending")
      .eq("user_id", userId)
      .eq("is_pending", false)
      .lt("amount", 0)
      .gte("date", startDate)
      .lt("date", endDateExclusive)
      .order("date", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);
    if (error || !data) throw new Error("Failed to fetch income history");
    transactions.push(...(data as IncomeHistoryTransaction[]));
    if (data.length < PAGE_SIZE) break;
  }
  return summarizeIncomeHistory(transactions, months, now);
}
