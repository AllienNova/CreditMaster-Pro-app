import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import StrategyLibraryPage from "../page";

const mockFetch = jest.fn();
const strategy = (over: Record<string, unknown>) => ({
  id: "s1",
  name: "Alpha",
  description: "First",
  category: "momentum",
  config: {},
  risk_params: { riskLevel: "low", timeframe: "day" },
  is_system: true,
  usage_count: 1,
  ...over,
});

beforeEach(() => {
  mockFetch.mockReset();
  global.fetch = mockFetch as unknown as typeof fetch;
});

describe("Strategy library", () => {
  it("does not give an unrated strategy a risk level", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [
          strategy({}),
          strategy({ id: "s2", name: "Beta", risk_params: {}, is_system: false }),
        ],
        count: 2,
      }),
    });
    render(<StrategyLibraryPage />);

    expect(await screen.findByText("Beta")).toBeInTheDocument();
    expect(screen.getByText("Risk not rated")).toBeInTheDocument();
    expect(screen.queryByText(/medium risk$/i, { selector: "span" })).toBeNull();
    expect(screen.queryByText(/swing|holds for/i)).not.toBeInTheDocument();
    expect(screen.getByText("2 strategies found")).toBeInTheDocument();
    expect(screen.getByLabelText("Search strategies")).toBeInTheDocument();
    expect(screen.getByLabelText("Category")).toBeInTheDocument();

    // The server total does not know about this filter.
    fireEvent.change(screen.getByLabelText("Risk level"), {
      target: { value: "low" },
    });
    expect(await screen.findByText("1 strategy found")).toBeInTheDocument();
  });

  it("announces a failed load and shows no count", async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Library is down" }),
    });
    render(<StrategyLibraryPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Library is down");
    expect(screen.queryByText(/strategies found/)).not.toBeInTheDocument();
  });

  it("says how often a strategy was opened only when someone counted", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [
          strategy({}),
          strategy({ id: "s2", name: "Beta", usage_count: 7 }),
          strategy({ id: "s3", name: "Gamma", usage_count: undefined }),
        ],
        count: 3,
      }),
    });
    render(<StrategyLibraryPage />);
    expect(await screen.findByText("Opened once")).toBeInTheDocument();
    expect(screen.getByText("Opened 7 times")).toBeInTheDocument();
    expect(screen.queryByText(/0 uses|0 times/)).not.toBeInTheDocument();
  });

  it("shows an empty state", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ data: [], count: 0 }),
    });
    render(<StrategyLibraryPage />);
    expect(
      await screen.findByRole("heading", { level: 2, name: "No strategies found" }),
    ).toBeInTheDocument();
  });
});
