/**
 * Credit reports page — envelope regression coverage.
 *
 * `GET /api/credit-bureau/report` answers `{ success, data }`, where `data` is
 * a per-bureau map of `BureauResponse<CreditReport>`. The page read
 * `data.reports`, a key no branch returns, so `reports` was always `[]` — and
 * an empty list routes straight to the "import your first report" screen. A
 * user with three pulled reports saw the onboarding screen.
 *
 * The children are stubbed: this covers the data path into them, and their own
 * rendering is their own suites' problem.
 *
 * ON MOCKING: MSW handler override, not `global.fetch`.
 */

import { render, screen, cleanup, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { rest } from "msw";

import { server } from "@/__tests__/mocks/server";
import CreditReportsPage from "../page";

jest.mock("@/components/credit-bureau/CreditScoreCard", () => ({
  __esModule: true,
  default: ({ score, bureau }: { score: number; bureau: string }) => (
    <div data-testid="score-card">
      {bureau}:{score}
    </div>
  ),
}));

jest.mock("@/components/credit-bureau/CreditReportViewer", () => ({
  __esModule: true,
  default: ({ report }: { report: { id: string } }) => (
    <div data-testid="report-viewer">{report.id}</div>
  ),
}));

jest.mock("@/components/credit-bureau/CreditReportImport", () => ({
  __esModule: true,
  default: () => <div data-testid="import-screen">import</div>,
}));

const REPORT = "http://localhost/api/credit-bureau/report";

function report(id: string, bureau: string, creditScore: number) {
  return {
    id,
    userId: "u-1",
    bureau,
    reportDate: "2026-01-01T00:00:00.000Z",
    creditScore,
    scoreFactors: [],
    personalInfo: {},
    accounts: [],
  };
}

function ok(data: unknown, bureau: string) {
  return { success: true, data, bureau, timestamp: "2026-01-01T00:00:00.000Z" };
}

function respondWith(body: unknown, status = 200) {
  server.use(
    rest.get(REPORT, (_req, res, ctx) =>
      res(ctx.status(status), ctx.json(body as Record<string, unknown>))
    )
  );
}

describe("CreditReportsPage", () => {
  afterEach(cleanup);

  it("renders the reports flattened out of the per-bureau envelope", async () => {
    respondWith({
      success: true,
      data: {
        experian: ok(report("r-ex", "experian", 712), "experian"),
        equifax: ok(report("r-eq", "equifax", 698), "equifax"),
      },
    });

    render(<CreditReportsPage />);

    await waitFor(() =>
      expect(screen.getAllByTestId("score-card")).toHaveLength(2)
    );
    expect(screen.queryByTestId("import-screen")).not.toBeInTheDocument();
  });

  it("selects the first report by default", async () => {
    respondWith({
      success: true,
      data: { experian: ok(report("r-ex", "experian", 712), "experian") },
    });

    render(<CreditReportsPage />);

    expect(await screen.findByTestId("report-viewer")).toHaveTextContent("r-ex");
  });

  it("shows the import screen only when there really are no reports", async () => {
    respondWith({ success: true, data: {} });

    render(<CreditReportsPage />);

    expect(await screen.findByTestId("import-screen")).toBeInTheDocument();
  });

  it("does not show the import screen to a user who has reports", async () => {
    // The precise failure: reading `.reports` returned `[]` on a full account,
    // so an existing user was shown onboarding on every visit.
    respondWith({
      success: true,
      data: { transunion: ok(report("r-tu", "transunion", 740), "transunion") },
    });

    render(<CreditReportsPage />);

    await screen.findByTestId("score-card");
    expect(screen.queryByTestId("import-screen")).not.toBeInTheDocument();
  });

  it("falls back to the import screen when the request fails", async () => {
    respondWith({ success: false, error: "bureau down" }, 500);

    render(<CreditReportsPage />);

    expect(await screen.findByTestId("import-screen")).toBeInTheDocument();
  });
});
