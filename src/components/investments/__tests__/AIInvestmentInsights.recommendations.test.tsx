import { render, screen } from "@testing-library/react";
import AIInvestmentInsights from "../AIInvestmentInsights";

const recommendation = (i: number) => ({
	id: `r${i}`,
	symbol: `SYM${i}`,
	name: `Holding ${i}`,
	type: "hold",
	reasoning: `Reason ${i}`,
	confidence: 50,
	targetPrice: 10,
	currentPrice: 9,
	potentialReturn: 2,
	riskLevel: "low",
	timeframe: "3 months",
});

describe("AIInvestmentInsights with server recommendations", () => {
	const originalFetch = global.fetch;

	afterEach(() => {
		global.fetch = originalFetch;
	});

	it("lists at most three of them", async () => {
		global.fetch = jest.fn(async () => ({
			ok: true,
			json: async () => ({
				data: {
					recommendations: [1, 2, 3, 4].map(recommendation),
					riskAnalysis: { overallRisk: "low", riskScore: 10, factors: [], recommendations: [] },
					diversificationSuggestions: [],
					marketPredictions: [],
					performanceForecasts: [],
					portfolioHealthScore: 62,
					aiInsights: [],
				},
			}),
		})) as unknown as typeof fetch;
		render(<AIInvestmentInsights />);
		expect(await screen.findByText("Reason 1")).toBeInTheDocument();
		expect(screen.getByText("Reason 3")).toBeInTheDocument();
		expect(screen.queryByText("Reason 4")).not.toBeInTheDocument();
	});
});
