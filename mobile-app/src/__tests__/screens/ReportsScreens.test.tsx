/** Reports: PDFs from fresh data, no invented values, no simulated upload. */
import React from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { Alert } from "react-native";

type Reply = { success: boolean; data?: unknown; error?: { message: string; code: string } };

/** What the API answers, by path without its query string. */
let mockReplies: Record<string, Reply | Promise<Reply>> = {};
const mockCalls: { method: string; path: string; body?: unknown }[] = [];
let mockParams: Record<string, string> = {};
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };

jest.mock("expo-router", () => ({
  get router() {
    return mockRouter;
  },
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  Redirect: "Redirect",
}));
jest.mock(
  "react-native/Libraries/Components/RefreshControl/RefreshControl",
  () => "RefreshControl",
);
jest.mock("../../services/api/client", () => {
  const call = (method: string) => async (path: string, body?: unknown) => {
    mockCalls.push({ method, path, body });
    const reply = mockReplies[`${method} ${path.split("?")[0]}`];
    if (!reply) throw new Error(`Unexpected request: ${method} ${path}`);
    return reply;
  };
  const api = {
    get: call("GET"),
    post: call("POST"),
    patch: call("PATCH"),
    delete: call("DELETE"),
  };
  return { __esModule: true, api, default: api, API_BASE_URL: "https://test/api" };
});

const ok = (data: unknown): Reply => ({ success: true, data });
const failed: Reply = {
  success: false,
  error: { message: "Server error", code: "HTTP_500" },
};
const press = (name: string | RegExp) =>
  fireEvent.press(screen.getByRole("button", { name }));

let alertSpy: jest.SpyInstance;
beforeEach(() => {
  jest.clearAllMocks();
  mockReplies = {};
  mockCalls.length = 0;
  mockParams = {};
  alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
});
afterEach(() => alertSpy.mockRestore());

const mockPrint = jest.fn();
const mockShare = jest.fn();
const mockCanShare = jest.fn();
const mockPick = jest.fn();
const mockUpload = jest.fn();
const mockOpen = jest.fn();
jest.mock("expo-print", () => ({
  printToFileAsync: (options: unknown) => mockPrint(options),
}));
jest.mock("expo-sharing", () => ({
  isAvailableAsync: () => mockCanShare(),
  shareAsync: (...args: unknown[]) => mockShare(...args),
}));
jest.mock("expo-document-picker", () => ({
  getDocumentAsync: (options: unknown) => mockPick(options),
}));
jest.mock("../../services/api/user", () => ({
  documentApi: { upload: (...args: unknown[]) => mockUpload(...args) },
}));
jest.mock("../../utils/openExternalUrl", () => ({
  openExternalUrl: (url: string) => mockOpen(url),
}));

import ComparisonScreen from "../../../app/reports/comparison";
import ReportsScreen from "../../../app/reports/index";
import UploadReportScreen from "../../../app/reports/upload";
import { useCreditStore } from "../../store/creditStore";

const REPORTS = "GET /credit-repair/reports";
const SCORES = "GET /credit-monitoring/scores";
const score = (value: number) => ({
  id: "s",
  userId: "u",
  score: value,
  scoreDate: "2026-04-03T00:00:00Z",
});

beforeEach(() => {
  mockPrint.mockResolvedValue({ uri: "file:///r.pdf" });
  mockShare.mockResolvedValue(undefined);
  mockCanShare.mockResolvedValue(true);
  mockOpen.mockResolvedValue(true);
  useCreditStore.setState({ scores: [], scoreError: null });
});

describe("Reports list", () => {
  it("lists the reports on file and links to the other screens", async () => {
    mockReplies[REPORTS] = ok({
      reports: [
        { id: "r1", bureau: "equifax", score: 701, report_date: "2026-04-03" },
        { id: "r2" },
      ],
    });
    render(<ReportsScreen />);
    expect(screen.getByLabelText("Loading your credit reports")).toBeTruthy();
    expect(await screen.findByText("Equifax report")).toBeTruthy();
    press(/^Equifax report/);
    press("Compare bureau scores");
    press("Store a credit report file");
    expect(mockRouter.push.mock.calls.flat()).toEqual([
      "/reports/r1",
      "/reports/comparison",
      "/reports/upload",
    ]);
  });

  it("tells a failure from an empty list", async () => {
    mockReplies[REPORTS] = failed;
    render(<ReportsScreen />);
    expect(
      await screen.findByText("Your credit reports could not be loaded."),
    ).toBeTruthy();
    mockReplies[REPORTS] = ok({ reports: [] });
    press("Try Again");
    expect(await screen.findByText("No credit reports on file")).toBeTruthy();
  });
});

describe("PDF summaries", () => {
  const make = async (title: string): Promise<string> => {
    mockReplies[REPORTS] = ok({ reports: [] });
    render(<ReportsScreen />);
    await screen.findByText("No credit reports on file");
    press(`Make ${title} PDF`);
    await waitFor(() =>
      expect(mockShare.mock.calls.length + alertSpy.mock.calls.length).toBe(1),
    );
    return mockPrint.mock.calls[0]?.[0].html ?? "";
  };

  it("prints real scores, leaves out 0 and escapes text", async () => {
    mockReplies[SCORES] = ok({ equifax: score(701), experian: score(0) });
    mockReplies["GET /credit/factors"] = ok({
      factors: [{ name: "Payment <b>history</b>", impact: "positive" }],
    });
    mockReplies["GET /credit-monitoring/alerts"] = ok([
      { id: "a", type: "new_account", title: "New account", severity: "high", createdAt: "" },
    ]);
    const html = await make("Credit summary");
    expect(html).toContain("<td>Equifax</td><td>701</td><td>Good</td><td>Apr 3, 2026</td>");
    expect(html).not.toContain("Experian");
    expect(html).toContain("Payment &lt;b&gt;history&lt;/b&gt;");
    expect(html).toContain("<td>Not available</td>");
  });

  it("makes no PDF when any part cannot be loaded", async () => {
    mockReplies[SCORES] = ok({ equifax: score(701) });
    mockReplies["GET /credit/factors"] = failed;
    mockReplies["GET /credit-monitoring/alerts"] = ok([]);
    await make("Credit summary");
    expect(mockPrint).not.toHaveBeenCalled();
    expect(alertSpy).toHaveBeenCalledWith(
      "No PDF was made",
      "Your credit factors could not be loaded, so no PDF was made.",
    );
  });

  it("prints Not available for totals nobody recorded", async () => {
    mockReplies["GET /financial/dashboard"] = ok({
      netWorth: 0,
      totalAssets: 0,
      totalLiabilities: 0,
      monthlyIncome: 0,
      monthlyExpenses: 0,
    });
    mockReplies["GET /financial/budgets"] = ok([]);
    mockReplies["GET /financial/debt"] = ok({ debts: [] });
    const html = await make("Financial overview");
    expect(html).toContain("<td>Net worth</td><td>Not available</td>");
    expect(html).toContain("No budgets set.");
    expect(html).toContain("No debts added.");
    expect(html).not.toContain("$0");
  });

  it("prints balances, budgets and debts", async () => {
    mockReplies["GET /financial/dashboard"] = ok({
      netWorth: 900,
      totalAssets: 1000,
      totalLiabilities: 100,
      monthlyIncome: 50,
      monthlyExpenses: 20,
    });
    mockReplies["GET /financial/budgets"] = ok([
      { id: "b", category: "food_dining", budgetedAmount: 200, spentAmount: 60 },
    ]);
    mockReplies["GET /financial/debt"] = ok({
      debts: [{ id: "d", balance: 100, interestRate: 19.5, minimumPayment: 25 }],
    });
    const html = await make("Financial overview");
    expect(html).toContain("<td>Net worth</td><td>$900</td>");
    expect(html).toContain("<td>Food dining</td><td>Monthly</td><td>$200</td><td>$60</td>");
    expect(html).toContain("<td>Unnamed debt</td><td>$100</td><td>19.5%</td><td>$25</td>");
  });

  it("labels trading as practice money", async () => {
    mockReplies["GET /trading/paper"] = ok({
      id: "p",
      name: "Paper",
      initialBalance: 100000,
      cashBalance: 90000,
      buyingPower: 90000,
      portfolioValue: 11000,
      totalValue: 101000,
    });
    mockReplies["GET /trading/paper/positions"] = ok([
      {
        id: "x",
        symbol: "ABC",
        side: "long",
        quantity: 10,
        avgEntryPrice: 1000,
        currentPrice: 1100,
        marketValue: 11000,
        unrealizedPL: 1000,
        unrealizedPLPercent: 10,
      },
    ]);
    const html = await make("Paper trading summary");
    expect(html).toContain("No real trades were placed.");
    expect(html).toContain("<td>ABC</td><td>10</td>");
  });

  it("says so when there is no paper account", async () => {
    mockReplies["GET /trading/paper"] = ok(null);
    mockReplies["GET /trading/paper/positions"] = ok([]);
    await make("Paper trading summary");
    expect(alertSpy).toHaveBeenCalledWith(
      "No PDF was made",
      "You have no paper trading account yet.",
    );
  });

  it("lists recorded deductions and claims no tax saved", async () => {
    mockReplies["GET /tax/deductions/summary"] = ok({
      totalDeductions: 300,
      byCategory: [{ category: "charity", amount: 300, percentage: 100 }],
    });
    const html = await make("Tax deductions");
    expect(html).toContain("<td>Charity</td><td>$300</td>");
    expect(html).not.toMatch(/saved|savings|refund/i);
  });

  it("does not claim a PDF was shared when the device cannot share", async () => {
    mockCanShare.mockResolvedValue(false);
    mockReplies["GET /tax/deductions/summary"] = ok({
      totalDeductions: 0,
      byCategory: [],
    });
    await make("Tax deductions");
    expect(mockShare).not.toHaveBeenCalled();
    expect(alertSpy).toHaveBeenCalledWith(
      "Sharing is not available",
      expect.any(String),
    );
  });
});

describe("Bureau comparison", () => {
  it("shows scores on file and says which are missing", async () => {
    mockReplies[SCORES] = ok({ equifax: score(701), experian: score(690), transunion: score(0) });
    render(<ComparisonScreen />);
    expect(await screen.findByText("701")).toBeTruthy();
    expect(screen.getByText("No score on file")).toBeTruthy();
    expect(screen.queryByText("0")).toBeNull();
    expect(
      screen.getByText("The highest and lowest are 11 points apart."),
    ).toBeTruthy();
    expect(screen.queryByText(/discrepancy|export/i)).toBeNull();
    press("How to dispute an error");
    expect(mockRouter.push).toHaveBeenCalledWith(
      "/help/guide-detail?id=dispute-errors",
    );
  });

  it("covers loading, failure, retry and no scores", async () => {
    mockReplies[SCORES] = failed;
    render(<ComparisonScreen />);
    expect(screen.getByLabelText("Loading your bureau scores")).toBeTruthy();
    expect(
      await screen.findByText("Your bureau scores could not be loaded."),
    ).toBeTruthy();
    mockReplies[SCORES] = ok({});
    press("Try Again");
    expect(await screen.findByText("No bureau scores on file")).toBeTruthy();
  });
});

describe("Upload", () => {
  const file = { uri: "file:///a.pdf", name: "a.pdf", size: 2048, mimeType: "application/pdf" };
  const choose = async (asset: object | null) => {
    mockPick.mockResolvedValue(
      asset ? { canceled: false, assets: [asset] } : { canceled: true, assets: null },
    );
    await act(async () => press(/^Choose (a|another) file$/));
  };

  it("sends the file and reports only that it was stored", async () => {
    mockUpload.mockResolvedValue({ success: true, data: { id: "d" } });
    render(<UploadReportScreen />);
    expect(screen.queryByText("Upload")).toBeNull();
    await choose(file);
    expect(screen.getByText("a.pdf, 2 KB")).toBeTruthy();
    press("Upload");
    expect(
      await screen.findByText("a.pdf is stored in your documents."),
    ).toBeTruthy();
    expect(mockUpload).toHaveBeenCalledWith(
      { uri: file.uri, name: file.name, type: file.mimeType },
      "credit_report",
    );
    press("See your documents");
    expect(mockRouter.push).toHaveBeenCalledWith("/documents");
  });

  it("keeps the file and shows the reason when the upload fails", async () => {
    mockUpload.mockResolvedValue({ success: false, error: { message: "You are offline." } });
    render(<UploadReportScreen />);
    await choose({ ...file, size: undefined, mimeType: undefined });
    press("Upload");
    expect(await screen.findByText("You are offline.")).toBeTruthy();
    expect(screen.queryByText(/is stored/)).toBeNull();
    expect(screen.getByText("Upload")).toBeTruthy();
  });

  it("refuses a large file, a cancelled choice and an unreadable one", async () => {
    render(<UploadReportScreen />);
    await choose({ ...file, size: 11 * 1024 * 1024 });
    expect(screen.getByText("Choose a file smaller than 10 MB.")).toBeTruthy();
    await choose(null);
    expect(screen.queryByText("Upload")).toBeNull();
    mockPick.mockRejectedValue(new Error("no"));
    await act(async () => press("Choose a file"));
    expect(screen.getByText(/could not be opened/)).toBeTruthy();
    await choose({ ...file, size: 5 * 1024 * 1024 });
    expect(screen.getByText("a.pdf, 5.0 MB")).toBeTruthy();
  });

  it("links to the official free report site and the letter draft", async () => {
    mockOpen.mockRejectedValue(new Error("no browser"));
    render(<UploadReportScreen />);
    press(/^Get your reports free/);
    expect(mockOpen).toHaveBeenCalledWith("https://www.annualcreditreport.com");
    expect(await screen.findByText(/in your browser\.$/)).toBeTruthy();
    press(/Draft a dispute letter/);
    expect(mockRouter.push).toHaveBeenCalledWith("/dispute/create");
  });
});
