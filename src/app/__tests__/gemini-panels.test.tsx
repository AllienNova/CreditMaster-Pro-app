/**
 * Gemini panels placed inside larger pages: present only when the server offers
 * them, and seeded only with what the page really knows.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import WeeklySummaryPage from "../insights/weekly-summary/page";
import JourneyPage from "../journey/page";
import DocumentsPage from "../documents/page";
import AIFinancialCoachPage from "../financial/coach/page";

jest.mock("@/components/ai/GeminiPodcastStudio", () => ({
	__esModule: true,
	default: (p: { defaultTopic?: string; defaultContext?: string }) => (
		<div data-testid="podcast">{`${p.defaultTopic}|${p.defaultContext ?? ""}`}</div>
	),
}));
jest.mock("@/components/ai/GeminiVisualStudio", () => ({
	__esModule: true,
	default: (p: { defaultPrompt?: string }) => <div data-testid="studio">{p.defaultPrompt}</div>,
}));
jest.mock("@/components/ai/GeminiDocumentScanner", () => ({
	__esModule: true,
	default: () => <div data-testid="scanner" />,
}));
jest.mock("@/components/ai/GeminiLiveCoach", () => ({
	__esModule: true,
	default: () => <div data-testid="voice" />,
}));
jest.mock("@/components/ai/GeminiResearchPanel", () => ({
	__esModule: true,
	default: () => <div data-testid="research" />,
}));
jest.mock("@/components/ai/GeminiQuantSimulator", () => ({
	__esModule: true,
	default: () => <div data-testid="simulator" />,
}));
jest.mock("@/components/ai/GeminiCallShield", () => ({
	__esModule: true,
	default: () => <div data-testid="calls" />,
}));
jest.mock("@/components/financial/AIFinancialCoach", () => ({
	__esModule: true,
	default: () => <div data-testid="action-plan" />,
}));
jest.mock("@/components/documents/DocumentLibrary", () => ({
	__esModule: true,
	default: () => <div data-testid="library" />,
}));
jest.mock("@/components/documents/DocumentStats", () => ({
	__esModule: true,
	default: () => <div data-testid="stats" />,
}));

const originalFetch = global.fetch;

function serveAvailability(state: { tools: boolean; documents?: boolean }): void {
	global.fetch = jest.fn(async () => ({
		ok: true,
		json: async () => ({ data: { documents: false, vault: false, consent: true, ...state } }),
	})) as unknown as typeof fetch;
}

/** Lets the availability read land before asserting something is absent. */
const availabilityRead = () =>
	waitFor(async () => {
		expect(global.fetch).toHaveBeenCalledWith("/api/ai/gemini/status");
		await new Promise((resolve) => setTimeout(resolve, 0));
	});

afterEach(() => {
	global.fetch = originalFetch;
});

describe("weekly summary podcast", () => {
	it("offers a topic but no figures, because the page has none to give", async () => {
		serveAvailability({ tools: true });
		render(<WeeklySummaryPage />);
		expect(await screen.findByTestId("podcast")).toHaveTextContent(
			/^Weekly Financial Vitality Briefing\|$/,
		);
	});

	it("is absent when tools are off", async () => {
		serveAvailability({ tools: false });
		render(<WeeklySummaryPage />);
		await availabilityRead();
		expect(screen.queryByTestId("podcast")).not.toBeInTheDocument();
	});
});

describe("journey visual studio", () => {
	it("is seeded with a neutral prompt, not invented progress", async () => {
		serveAvailability({ tools: true });
		render(<JourneyPage />);
		expect(await screen.findByTestId("studio")).toHaveTextContent(
			/^A path that leads to a financial goal$/,
		);
	});

	it("is absent when tools are off", async () => {
		serveAvailability({ tools: false });
		render(<JourneyPage />);
		await availabilityRead();
		expect(screen.queryByTestId("studio")).not.toBeInTheDocument();
	});
});

describe("documents scanner", () => {
	it("appears only when document processing is allowed", async () => {
		serveAvailability({ tools: true, documents: true });
		render(<DocumentsPage />);
		expect(await screen.findByTestId("scanner")).toBeInTheDocument();
	});

	it("is absent when tools are on but documents are not", async () => {
		serveAvailability({ tools: true, documents: false });
		render(<DocumentsPage />);
		await availabilityRead();
		expect(screen.queryByTestId("scanner")).not.toBeInTheDocument();
		expect(screen.getByTestId("library")).toBeInTheDocument();
	});
});

describe("financial coach workspace", () => {
	it("offers only the action plan when tools are off", async () => {
		serveAvailability({ tools: false });
		render(<AIFinancialCoachPage />);
		await availabilityRead();
		expect(screen.getByTestId("action-plan")).toBeInTheDocument();
		expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
	});

	it("switches between each Gemini workspace when tools are on", async () => {
		serveAvailability({ tools: true });
		render(<AIFinancialCoachPage />);
		await screen.findByRole("tablist");

		const workspaces = [
			["Live voice", "voice"],
			["Research", "research"],
			["Podcast", "podcast"],
			["Simulator", "simulator"],
			["Call notes", "calls"],
			["Action plan", "action-plan"],
		];
		for (const [tab, testId] of workspaces) {
			fireEvent.click(screen.getByRole("tab", { name: tab }));
			expect(screen.getByRole("tab", { name: tab })).toHaveAttribute("aria-selected", "true");
			expect(screen.getByTestId(testId)).toBeInTheDocument();
		}
		expect(screen.queryByTestId("voice")).not.toBeInTheDocument();
	});
});
