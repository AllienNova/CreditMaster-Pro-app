/**
 * ModelMonitoring: no sample data in place of real usage (G-010).
 *
 * The component used to default `usageData` and `trends` to a built-in sample
 * set (invented request counts, costs and a 99.x% success rate), so an admin
 * with no recorded usage saw numbers that described nothing. With no data it
 * now says so.
 */

import React from "react";
import { render, screen } from "@testing-library/react";
import ModelMonitoring, {
  type ModelUsageData,
} from "@/components/admin/ModelMonitoring";

describe("ModelMonitoring", () => {
  it("shows an empty state, and no figures, when no usage is recorded", () => {
    render(<ModelMonitoring />);

    expect(screen.getByTestId("model-monitoring-empty")).toHaveTextContent(
      "No model usage recorded yet.",
    );
    expect(screen.queryByText(/Total Requests/i)).not.toBeInTheDocument();
    expect(screen.queryAllByText(/\d+(\.\d+)?\s*%/)).toHaveLength(0);
  });

  it("renders the usage it is given, and notes a missing trend", () => {
    const usage: ModelUsageData[] = [
      {
        modelId: "model-a",
        modelName: "Model A",
        provider: "provider-a",
        requests: 3,
        inputTokens: 100,
        outputTokens: 50,
        totalCost: 0.25,
        avgLatency: 120,
        errorRate: 0,
        successRate: 100,
      },
    ];

    render(<ModelMonitoring usageData={usage} />);

    expect(
      screen.queryByTestId("model-monitoring-empty"),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Total Requests")).toBeInTheDocument();
    // Shown in the summary card and in the model's row.
    expect(screen.getAllByText("120ms").length).toBeGreaterThan(0);
    expect(screen.getByText("No usage trend recorded yet.")).toBeInTheDocument();
  });
});
