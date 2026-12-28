/** AI use and cost for admins: real figures or a plain "not recorded". */
import { fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom";
import ModelMonitoring, {
  type ModelUsageData,
} from "../admin/ModelMonitoring";

const usage = (
  modelName: string,
  provider: string,
  requests: number,
  totalCost: number,
): ModelUsageData => ({
  modelId: modelName,
  modelName,
  provider,
  requests,
  inputTokens: 1_000_000,
  outputTokens: 500_000,
  totalCost,
  avgLatency: 100,
  errorRate: 0,
  successRate: 100,
});

const DATA = [usage("Alpha", "One", 10, 30), usage("Beta", "Two", 90, 10)];
const TRENDS = [{ date: "2026-12-01", requests: 5, cost: 4, tokens: 9 }];

const modelOrder = () =>
  within(screen.getByRole("table"))
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.textContent?.match(/Alpha|Beta/)?.[0]);

describe("ModelMonitoring", () => {
  it("shows no figure when nothing is recorded", () => {
    render(<ModelMonitoring />);
    expect(screen.getByText(/Not recorded yet/)).toBeInTheDocument();
    expect(screen.queryByText(/\d/)).not.toBeInTheDocument();
  });

  it("adds up the figures it is given", () => {
    render(<ModelMonitoring usageData={DATA} trends={TRENDS} />);
    expect(screen.getByText("$40.00")).toBeInTheDocument();
    expect(screen.getByText("3.0M")).toBeInTheDocument();
    expect(screen.getByText("$30.00 (75.0%)")).toBeInTheDocument();
  });

  it("sorts by the chosen figure in either direction", () => {
    render(<ModelMonitoring usageData={DATA} trends={TRENDS} />);
    expect(modelOrder()).toEqual(["Alpha", "Beta"]);
    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "requests" },
    });
    expect(modelOrder()).toEqual(["Beta", "Alpha"]);
    fireEvent.click(screen.getByRole("button", { name: "↓" }));
    expect(modelOrder()).toEqual(["Alpha", "Beta"]);
  });

  it("reports the chosen range", () => {
    const onDateRangeChange = jest.fn();
    render(
      <ModelMonitoring
        usageData={DATA}
        trends={TRENDS}
        onDateRangeChange={onDateRangeChange}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Month" }));
    expect(onDateRangeChange).toHaveBeenCalledWith("month");
  });
});
