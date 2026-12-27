import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import GeminiLiveCoach from "../GeminiLiveCoach";
import GeminiDocumentScanner from "../GeminiDocumentScanner";
import GeminiResearchPanel from "../GeminiResearchPanel";

jest.mock("next/link", () => {
	return function MockLink({
		children,
		href,
	}: {
		children: React.ReactNode;
		href: string;
	}) {
		return <a href={href}>{children}</a>;
	};
});

jest.mock("@/hooks/useGeminiAvailability", () => ({
	useGeminiAvailability: () => ({ tools: true, documents: true, vault: true, consent: true }),
	isGeminiToolOn: () => true,
}));

describe("Gemini 4 Web Components", () => {
	const originalFetch = global.fetch;

	beforeEach(() => {
		global.fetch = jest.fn();
	});

	afterAll(() => {
		global.fetch = originalFetch;
	});

	it("renders GeminiLiveCoach with voice selector and educational disclaimer", () => {
		render(<GeminiLiveCoach focusArea="credit" />);
		expect(
			screen.getByRole("heading", { name: /Gemini 4 Live Voice Coach/i }),
		).toBeInTheDocument();
		expect(screen.getByLabelText(/Coach voice/i)).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: /Start Live Coach/i }),
		).toBeInTheDocument();
		expect(
			screen.getByText(/Educational guidance only/i),
		).toBeInTheDocument();
	});

	it("renders GeminiDocumentScanner and displays upload validation", () => {
		render(<GeminiDocumentScanner />);
		expect(
			screen.getByRole("heading", {
				name: /Multimodal Document Scanner/i,
			}),
		).toBeInTheDocument();
		expect(
			screen.getByLabelText(/What do you want checked/i),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: /Analyze with Gemini 4/i }),
		).toBeDisabled();
	});

	it("submits grounded financial research and displays citations", async () => {
		(global.fetch as jest.Mock).mockResolvedValueOnce({
			ok: true,
			json: async () => ({
				success: true,
				data: {
					mode: "grounded",
					interactionId: "int-100",
					answer: "The 2026 IRA limit is verified online.",
					citations: [{ title: "IRS.gov", url: "https://www.irs.gov" }],
				},
			}),
		});

		render(<GeminiResearchPanel />);
		const input = screen.getByLabelText(/Financial research query/i);
		fireEvent.change(input, {
			target: { value: "What are 2026 IRA contribution limits?" },
		});
		fireEvent.click(screen.getByRole("button", { name: /Search & Ground/i }));

		await waitFor(() => {
			expect(
				screen.getByText(/The 2026 IRA limit is verified online/i),
			).toBeInTheDocument();
		});
		expect(screen.getByRole("link", { name: /IRS\.gov/i })).toHaveAttribute(
			"href",
			"https://www.irs.gov",
		);
	});
});
