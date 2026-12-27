import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import GeminiPodcastStudio from "../GeminiPodcastStudio";
import GeminiQuantSimulator from "../GeminiQuantSimulator";
import GeminiVisualStudio from "../GeminiVisualStudio";
import GeminiCallShield from "../GeminiCallShield";
import GeminiMorningBrief from "../GeminiMorningBrief";
import GeminiCreditEvidenceVault from "../GeminiCreditEvidenceVault";

jest.mock("@/hooks/useGeminiAvailability", () => ({
	useGeminiAvailability: () => ({ tools: true, documents: true, vault: true, consent: true }),
	isGeminiToolOn: () => true,
}));

describe("Gemini Any-to-Any Multimodal Studio Components", () => {
	const originalFetch = global.fetch;

	beforeEach(() => {
		global.fetch = jest.fn();
	});

	afterAll(() => {
		global.fetch = originalFetch;
	});

	it("renders GeminiPodcastStudio and generates a 2-host audio briefing", async () => {
		(global.fetch as jest.Mock).mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				success: true,
				data: {
					title: "Weekly Vitality Check",
					summary: "Credit and cash flow overview.",
					turns: [
						{
							speaker: "Maya",
							style: "warm",
							text: "Welcome back to Fynvita.",
							estimatedSeconds: 4,
						},
					],
					audioBase64: "UklGRg==",
					audioMimeType: "audio/wav",
					totalDurationSeconds: 4,
					bargeInContext: "Episode context",
					scriptModel: "gemini-4-hydrogen",
					ttsModel: "gemini-3.8-flash-tts",
					disclaimer: "Educational only.",
				},
			}),
		});

		render(<GeminiPodcastStudio />);
		fireEvent.click(
			screen.getByRole("button", { name: /Generate 2-Host Audio/i }),
		);

		await waitFor(() => {
			expect(screen.getByText(/Weekly Vitality Check/i)).toBeInTheDocument();
		});
		expect(
			screen.getByRole("button", { name: /Interrupt & Ask Live/i }),
		).toBeInTheDocument();
	});

	it("renders GeminiQuantSimulator and displays verified Python output", async () => {
		(global.fetch as jest.Mock).mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				success: true,
				data: {
					interactionId: "sim-1",
					scenarioType: "debt_payoff",
					answer: "Avalanche saves $920 over 14 months.",
					codeBlocks: [{ language: "python", code: "print(920)" }],
					stdoutBlocks: ["920"],
					charts: [],
					model: "gemini-4-hydrogen",
					disclaimer: "Educational only.",
				},
			}),
		});

		render(<GeminiQuantSimulator />);
		fireEvent.click(
			screen.getByRole("button", { name: /Run Verified Simulation/i }),
		);

		await waitFor(() => {
			expect(
				screen.getByText(/Avalanche saves \$920 over 14 months/i),
			).toBeInTheDocument();
		});
		expect(
			screen.getByRole("button", { name: /Inspect Python & Stdout/i }),
		).toBeInTheDocument();
	});

	it("renders GeminiVisualStudio and generates a visual asset with download links", async () => {
		(global.fetch as jest.Mock).mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				success: true,
				data: {
					preset: "svg_infographic",
					model: "gemini-nano-banana-3",
					imageBase64: "cG5n",
					imageMimeType: "image/png",
					svgMarkup: "<svg><rect /></svg>",
					caption: "Roadmap SVG ready",
					aspectRatio: "16:9",
					imageSize: "2K",
					disclaimer: "Educational only.",
				},
			}),
		});

		render(<GeminiVisualStudio />);
		fireEvent.click(
			screen.getByRole("button", { name: /Generate Visual Asset/i }),
		);

		await waitFor(() => {
			expect(screen.getByText(/Roadmap SVG ready/i)).toBeInTheDocument();
		});
		expect(
			screen.getByRole("link", { name: /Download Layered SVG/i }),
		).toBeInTheDocument();
	});

	it("renders GeminiCallShield with upload and live call shield tabs", () => {
		render(<GeminiCallShield />);
		expect(
			screen.getByRole("heading", {
				name: /Lender \/ Collector Call & Live Shield/i,
			}),
		).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: /Live Call Shield/i }));
		expect(
			screen.getByRole("button", { name: /Start Live Call Captioning/i }),
		).toBeInTheDocument();
	});

	it("renders GeminiMorningBrief and displays probabilistic brief + citations", async () => {
		(global.fetch as jest.Mock).mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				success: true,
				data: {
					interactionId: "mb-1",
					tickers: ["SPY", "AAPL"],
					model: "gemini-4-hydrogen",
					summary: "10th/50th/90th percentile ranges computed.",
					catalysts: "FOMC minutes tomorrow.",
					citations: [{ title: "SEC.gov", url: "https://www.sec.gov" }],
					codeBlocks: [],
					stdoutBlocks: [],
					charts: [],
					triage: {
						volatilityRegime: "normal",
						regimeConfidence: 0.85,
						materialCatalystDetected: { probability: 0.8, confidence: 0.8 },
						multiDocumentConflict: { probability: 0.1, confidence: 0.9 },
						attentionUrgency: { score: 2, confidence: 0.8 },
					},
				},
			}),
		});

		render(<GeminiMorningBrief />);
		fireEvent.click(
			screen.getByRole("button", { name: /Generate Morning Brief/i }),
		);

		await waitFor(() => {
			expect(
				screen.getByText(/10th\/50th\/90th percentile ranges computed/i),
			).toBeInTheDocument();
		});
		expect(screen.getByRole("link", { name: /SEC\.gov/i })).toHaveAttribute(
			"href",
			"https://www.sec.gov",
		);
	});

	it("renders GeminiCreditEvidenceVault and searches the Embedding 2 vault", async () => {
		(global.fetch as jest.Mock).mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				success: true,
				data: {
					mode: "search",
					items: [
						{
							id: "v1",
							title: "USPS Certified Receipt",
							modality: "image",
							summary: "Delivered Nov 14",
							tags: ["usps"],
							similarity: 0.91,
						},
					],
				},
			}),
		});

		render(<GeminiCreditEvidenceVault />);
		fireEvent.change(
			screen.getByLabelText(/Search cross-modal evidence vault/i),
			{ target: { value: "USPS receipt" } },
		);
		fireEvent.click(screen.getByRole("button", { name: /Search Vault/i }));

		await waitFor(() => {
			expect(screen.getByText(/USPS Certified Receipt/i)).toBeInTheDocument();
		});
	});
});
