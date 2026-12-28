/**
 * The PDF summaries on the Reports screen.
 *
 * Each builder asks the server first and throws when it cannot answer, so a
 * PDF is never made from stale or missing data. A value nobody recorded prints
 * as "Not available", never as 0.
 */

import { getScoreLabel } from "../constants/theme";
import { creditMonitoringApi, creditScoreApi } from "../services/api/credit";
import {
  budgetApi,
  debtApi,
  financialOverviewApi,
} from "../services/api/financial";
import { taxDeductionsApi } from "../services/api/tax";
import { tradingApi } from "../services/api/trading";
import type { ApiResponse } from "../services/api/types";
import { formatCategory, formatDay, formatDollars } from "./coachMath";

const MISSING = "Not available";
const MAX_ALERTS = 5;

type Cell = string | number;

export function escapeHtml(value: Cell): string {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function required<T>(res: ApiResponse<T>, what: string): NonNullable<T> {
  if (res.success && res.data !== undefined && res.data !== null) {
    return res.data;
  }
  throw new Error(`Your ${what} could not be loaded, so no PDF was made.`);
}

/** Every cell is escaped here, so callers pass plain text. */
function table(
  title: string,
  head: string[],
  rows: Cell[][],
  empty: string,
): string {
  const line = (tag: string, cells: Cell[]) =>
    `<tr>${cells.map((cell) => `<${tag}>${escapeHtml(cell)}</${tag}>`).join("")}</tr>`;
  const body =
    rows.length > 0
      ? `<table>${line("th", head)}${rows.map((row) => line("td", row)).join("")}</table>`
      : `<p>${escapeHtml(empty)}</p>`;
  return `<h2>${escapeHtml(title)}</h2>${body}`;
}

function page(title: string, sections: string[], note: string): string {
  const now = new Date().toLocaleString("en-US", {
    dateStyle: "long",
    timeStyle: "short",
  });
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8" /><title>${escapeHtml(title)}</title>
<style>
body { font-family: -apple-system, Roboto, sans-serif; color: #111827; padding: 40px; font-size: 14px; }
h1 { font-size: 26px; margin: 0; }
h2 { font-size: 18px; margin: 28px 0 8px; }
table { width: 100%; border-collapse: collapse; }
th, td { text-align: left; padding: 8px; border-bottom: 1px solid #D1D5DB; }
p { color: #4B5563; }
</style></head><body>
<h1>${escapeHtml(title)}</h1><p>Made with Fynvita on ${escapeHtml(now)}</p>
${sections.join("\n")}
<p>${escapeHtml(note)}</p>
</body></html>`;
}

const percent = (value: number) => `${value.toFixed(1)}%`;

async function creditSummary(): Promise<string> {
  const [scoreRes, factorRes, alertRes] = await Promise.all([
    creditScoreApi.getScores(),
    creditScoreApi.getFactors(),
    creditMonitoringApi.getAlerts(),
  ]);
  const scores = required(scoreRes, "credit scores").filter((s) => s.score > 0);
  const factors = required(factorRes, "credit factors").factors ?? [];
  const alerts = required(alertRes, "credit alerts").items;
  return page(
    "Credit summary",
    [
      table(
        "Scores on file",
        ["Bureau", "Score", "Range", "Date"],
        scores.map((s) => [
          formatCategory(s.bureau),
          s.score,
          getScoreLabel(s.score),
          formatDay(s.date) ?? MISSING,
        ]),
        "No credit scores on file.",
      ),
      table(
        "Score factors",
        ["Factor", "Effect"],
        factors.map((f) => [f.name, formatCategory(f.impact)]),
        "No factors have been worked out.",
      ),
      table(
        "Latest alerts",
        ["Alert", "Severity", "Date"],
        alerts
          .slice(0, MAX_ALERTS)
          .map((a) => [
            a.title,
            formatCategory(a.severity),
            formatDay(a.createdAt) ?? MISSING,
          ]),
        "No alerts on file.",
      ),
    ],
    "Lenders may use other scores, and each scoring model can give a different number.",
  );
}

async function financialOverview(): Promise<string> {
  const [dashboardRes, budgetRes, debtRes] = await Promise.all([
    financialOverviewApi.getDashboard(),
    budgetApi.getAll(),
    debtApi.getOverview(),
  ]);
  const money = required(dashboardRes, "financial overview");
  const { budgets } = required(budgetRes, "budgets");
  const { debts } = required(debtRes, "debts");
  // The server totals an account-less user as 0 on both sides.
  const hasBalances = money.totalAssets !== 0 || money.totalLiabilities !== 0;
  const hasFlow = money.monthlyIncome !== 0 || money.monthlyExpenses !== 0;
  const balance = (n: number) => (hasBalances ? formatDollars(n) : MISSING);
  const flow = (n: number) => (hasFlow ? formatDollars(n) : MISSING);
  return page(
    "Financial overview",
    [
      table(
        "Totals",
        ["Item", "Amount"],
        [
          ["Net worth", balance(money.netWorth)],
          ["Assets", balance(money.totalAssets)],
          ["Debts and other liabilities", balance(money.totalLiabilities)],
          ["Income this month", flow(money.monthlyIncome)],
          ["Spending this month", flow(money.monthlyExpenses)],
        ],
        MISSING,
      ),
      table(
        "Budgets",
        ["Category", "Period", "Limit", "Spent"],
        budgets.map((b) => [
          formatCategory(b.category),
          formatCategory(b.period),
          formatDollars(b.limit),
          formatDollars(b.spent),
        ]),
        "No budgets set.",
      ),
      table(
        "Debts",
        ["Name", "Balance", "Interest rate", "Minimum payment"],
        debts.map((d) => [
          d.name || "Unnamed debt",
          formatDollars(d.balance),
          percent(d.interestRate),
          formatDollars(d.minimumPayment),
        ]),
        "No debts added.",
      ),
    ],
    "Based on the accounts, budgets and debts you have added to Fynvita.",
  );
}

async function paperTrading(): Promise<string> {
  const [accountRes, positionRes] = await Promise.all([
    tradingApi.getPaperAccount(),
    tradingApi.getPaperPositions(),
  ]);
  if (accountRes.success && !accountRes.data) {
    throw new Error("You have no paper trading account yet.");
  }
  const account = required(accountRes, "paper trading account");
  const positions = required(positionRes, "paper positions");
  return page(
    "Paper trading summary",
    [
      table(
        "Practice account",
        ["Item", "Amount"],
        [
          ["Starting balance", formatDollars(account.initialBalance)],
          ["Cash", formatDollars(account.cashBalance)],
          ["Total value", formatDollars(account.totalValue)],
        ],
        MISSING,
      ),
      table(
        "Open positions",
        ["Symbol", "Quantity", "Average price", "Market value", "Gain or loss"],
        positions.map((p) => [
          p.symbol,
          p.quantity,
          formatDollars(p.avgEntryPrice),
          formatDollars(p.marketValue),
          formatDollars(p.unrealizedPL),
        ]),
        "No open positions.",
      ),
    ],
    "Paper trading uses practice money. No real trades were placed.",
  );
}

async function deductions(): Promise<string> {
  const year = new Date().getFullYear();
  const summary = required(
    await taxDeductionsApi.getSummary(year),
    "deductions",
  );
  return page(
    `Deductions recorded for ${year}`,
    [
      table(
        "By category",
        ["Category", "Amount"],
        summary.byCategory.map((c) => [
          formatCategory(c.category),
          formatDollars(c.amount),
        ]),
        "No deductions recorded for this year.",
      ),
      table(
        "Total",
        ["Item", "Amount"],
        [["All recorded deductions", formatDollars(summary.totalDeductions)]],
        MISSING,
      ),
    ],
    "This lists what you recorded. It is not tax advice or a tax return, and not every recorded amount can be deducted.",
  );
}

export const PDF_REPORTS = {
  credit: creditSummary,
  financial: financialOverview,
  trading: paperTrading,
  tax: deductions,
} as const;

export type PdfReportType = keyof typeof PDF_REPORTS;
