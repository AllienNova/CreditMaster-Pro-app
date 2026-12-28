import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";

jest.mock("next/navigation", () => ({ useRouter: () => ({}) }));

import TradingSignalsPage from "../page";

const mockFetch = jest.fn();
const signal = {
  id: "s1",
  symbol: "ACME",
  assetType: "stock",
  signalType: "buy",
  status: "active",
  currentPrice: 110,
  entryPrice: 100,
  targetPrice: 130,
  stopLoss: 90,
  confidence: 0.7,
  riskRewardRatio: 3,
  reasoning: "Because",
  analysisTypes: ["technical"],
  timeframe: "1d",
  generatedAt: "2026-12-01T12:00:00.000Z",
};
const performance = (totalSignals: number) => ({
  successRate: 0,
  averageReturn: 0,
  totalReturn: 0,
  totalSignals,
  executedSignals: 0,
});

function serve(
  signals: unknown[],
  { total = 0, generateOk = true, listOk = true } = {},
) {
  mockFetch.mockImplementation(async (url: string) => {
    if (url.endsWith("/performance"))
      return { ok: true, json: async () => ({ data: performance(total) }) };
    if (url.endsWith("/generate")) return { ok: generateOk };
    return { ok: listOk, json: async () => ({ data: signals }) };
  });
}

beforeEach(() => {
  mockFetch.mockReset();
  global.fetch = mockFetch as unknown as typeof fetch;
});

describe("Trading signals", () => {
  it("shows no track record before there are signals", async () => {
    serve([]);
    render(<TradingSignalsPage />);
    expect(
      await screen.findByText("No signals found matching your filters"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Success Rate")).not.toBeInTheDocument();
    expect(screen.getByText(/They can be wrong/)).toBeInTheDocument();
  });

  it("labels a missing entry price instead of inventing a change", async () => {
    serve([signal, { ...signal, id: "s2", symbol: "HOOLI", entryPrice: undefined }], {
      total: 2,
    });
    render(<TradingSignalsPage />);
    expect(await screen.findByText("HOOLI")).toBeInTheDocument();
    expect(screen.getByText("+10.00% since entry")).toBeInTheDocument();
    expect(screen.getAllByText(/since entry/)).toHaveLength(1);
    expect(screen.getByText("Not set")).toBeInTheDocument();
    expect(await screen.findByText("Success Rate")).toBeInTheDocument();
  });

  it("has labelled filters and an honest refresh toggle", async () => {
    serve([]);
    render(<TradingSignalsPage />);
    await screen.findByText("No signals found matching your filters");

    fireEvent.change(screen.getByLabelText("Symbols"), {
      target: { value: "acme" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    fireEvent.change(screen.getByLabelText("Timeframe"), {
      target: { value: "1w" },
    });
    fireEvent.change(screen.getByLabelText(/Min Confidence/), {
      target: { value: "0.5" },
    });
    await waitFor(() =>
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringMatching(/symbols=ACME.*minConfidence=0.5.*timeframe=1w/),
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove ACME" }));

    const toggle = screen.getByRole("button", { name: "Auto-refresh on" });
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(toggle);
    expect(
      screen.getByRole("button", { name: "Auto-refresh off" }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("keeps the dialog open and says so when generation fails", async () => {
    serve([], { generateOk: false });
    render(<TradingSignalsPage />);
    fireEvent.click(screen.getByRole("button", { name: "+ Generate Signal" }));
    const dialog = screen.getByRole("dialog", {
      name: "Generate Trading Signal",
    });
    fireEvent.change(screen.getByLabelText("Symbol"), {
      target: { value: "acme" },
    });
    fireEvent.change(screen.getByLabelText("Asset Type"), {
      target: { value: "etf" },
    });
    const submit = () =>
      fireEvent.click(screen.getByRole("button", { name: /^Generate$/ }));
    submit();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Failed to generate signal",
    );
    expect(dialog).toBeInTheDocument();

    serve([]);
    submit();
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });

  it("does not show a failed load as no signals", async () => {
    serve([], { listOk: false });
    render(<TradingSignalsPage />);
    expect(await screen.findByText("Failed to fetch signals")).toBeInTheDocument();
    expect(
      screen.queryByText("No signals found matching your filters"),
    ).not.toBeInTheDocument();
  });
});
