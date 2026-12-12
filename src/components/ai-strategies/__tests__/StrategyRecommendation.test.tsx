/**
 * StrategyRecommendation: no predicted success rate or credit impact (G-010).
 *
 * The card showed "Success Rate N%" and "Credit Impact +N pts" from
 * predictive_analysis fields that the engine filled with constants. Those
 * fields are gone; the predictive block now shows only the timeline.
 */

import React from "react";
import { render, screen } from "@testing-library/react";
import StrategyRecommendation from "@/components/ai-strategies/StrategyRecommendation";
import type { AIStrategySummary } from "@/types/ai-strategy";

const strategy: AIStrategySummary = {
  loan_id: "loan-1",
  recommendation_id: "rec-1",
  ai_confidence_score: 0.7,
  predictive_analysis: {
    predicted_timeline: 120,
    predicted_financial_impact: 0,
    confidence_level: 0.7,
    key_success_factors: [],
    potential_obstacles: [],
    mitigation_strategies: [],
  },
  automation_level: 0.3,
  expected_outcomes: ["Lower monthly payment"],
  risk_mitigation: [],
  created_at: "2026-01-01T00:00:00.000Z",
};

function renderCard(s: AIStrategySummary = strategy) {
  return render(
    <StrategyRecommendation
      strategy={s}
      rank={1}
      isSelected={false}
      onSelect={jest.fn()}
      onGenerateExecutionPlan={jest.fn()}
    />,
  );
}

describe("StrategyRecommendation", () => {
  it("shows the predicted timeline and no success rate or credit impact", () => {
    renderCard();

    expect(screen.getByText("Timeline")).toBeInTheDocument();
    expect(screen.getByText("120 days")).toBeInTheDocument();
    expect(screen.queryByText(/Success Rate/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Credit Impact/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/\+\d+\s*pts/)).not.toBeInTheDocument();
  });
});
