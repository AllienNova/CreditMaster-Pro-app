import { NextRequest, NextResponse } from "next/server";
import { withPermission } from "@/lib/auth/api-guard";
import { JWTUser } from "@/lib/auth/jwt-validation";
import { incomeHistoryMonthsSchema } from "@/lib/financial/income-history";
import { getIncomeHistory } from "@/lib/financial/income-history-service";

export const GET = withPermission(
  "financial:read",
  async (request: NextRequest, user: JWTUser) => {
    const months = incomeHistoryMonthsSchema.safeParse(
      request.nextUrl.searchParams.get("months") ?? "6",
    );
    if (!months.success)
      return NextResponse.json(
        { error: "Months must be 3, 6, or 12" },
        { status: 400 },
      );
    try {
      const data = await getIncomeHistory(user.id, months.data);
      return NextResponse.json(
        { success: true, data },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    } catch {
      return NextResponse.json(
        { error: "Unable to load income history" },
        { status: 500 },
      );
    }
  },
);
