import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import GeminiPodcastStudio from "../GeminiPodcastStudio";
import GeminiQuantSimulator from "../GeminiQuantSimulator";
import GeminiVisualStudio from "../GeminiVisualStudio";
import GeminiResearchPanel from "../GeminiResearchPanel";
import {
	ABC_BASE64,
	REFUSALS,
	chooseFiles,
	failFileReads,
	fetchMock,
	file,
	refusal,
	reply,
	sentBody,
	succeed,
	type,
} from "./utils/geminiHarness";

jest.mock("@/hooks/useGeminiAvailability", () => ({
	useGeminiAvailability: () => ({ tools: true, documents: true, vault: true, consent: true }),
	isGeminiToolOn: () => true,
}));

const originalFetch = global.fetch;
beforeEach(() => {
	global.fetch = jest.fn();
});
afterEach(() => {
	jest.useRealTimers();
});
afterAll(() => {
	global.fetch = originalFetch;
});

const button = (name: RegExp) => screen.getByRole("button", { name });
const click = (name: RegExp) => fireEvent.click(button(name));

/** Server refusals and the fallbacks behave alike in every one-button tool. */
function describeFailures(
	Tool: () => React.ReactElement,
	action: RegExp,
	refusedFallback: string,
	lostFallback: string,
) {
	it.each(REFUSALS)("shows the server message on %i", async (status, message) => {
		fetchMock().mockResolvedValueOnce(refusal(status, message));
		render(<Tool />);
		click(action);
		expect(await screen.findByRole("alert")).toHaveTextContent(message);
		expect(button(action)).toBeEnabled();
	});

	it("has fallback messages", async () => {
		fetchMock().mockResolvedValueOnce(reply({ success: false }, 500)).mockRejectedValueOnce("offline");
		render(<Tool />);
		click(action);
		expect(await screen.findByRole("alert")).toHaveTextContent(refusedFallback);
		click(action);
		await waitFor(() => expect(fetchMock()).toHaveBeenCalledTimes(2));
		expect(await screen.findByRole("alert")).toHaveTextContent(lostFallback);
	});
}

describe("GeminiPodcastStudio", () => {
	const episode = {
		title: "Cash check",
		summary: "Two hosts.",
		turns: [{ speaker: "Devon", style: "calm", text: "Hello.", estimatedSeconds: 2 }],
		audioBase64: "UklGRg==",
		audioMimeType: "audio/wav",
		totalDurationSeconds: 2,
		bargeInContext: "ctx",
	};
	const generate = /Create the audio/;

	it("sends topic, notes, tone and chart, then offers audio and the live co-host", async () => {
		fetchMock().mockResolvedValueOnce(succeed(episode));
		const view = render(<GeminiPodcastStudio />);
		type(screen.getByLabelText(/Briefing topic/i), "  Debt plan  ");
		type(screen.getByLabelText(/Financial summary/i), " $400 spare ");
		type(screen.getByLabelText(/Host tone/i), "analytical");
		chooseFiles(view.container, file("c.png", "image/png"));
		click(generate);
		expect(button(/Creating the audio…/)).toBeDisabled();

		expect(await screen.findByText("Hello.")).toBeInTheDocument();
		expect(sentBody()).toEqual({
			topic: "Debt plan",
			financialContext: "$400 spare",
			tone: "analytical",
			chartImage: { mimeType: "image/png", base64Data: ABC_BASE64 },
		});
		expect(screen.getByRole("link", { name: /Download WAV/ })).toHaveAttribute("href", "data:audio/wav;base64,UklGRg==");
		click(/Ask a question out loud/);
		expect(screen.getByRole("heading", { name: "Ask about this episode" })).toBeInTheDocument();
		click(/Hide questions/);
		expect(screen.queryByRole("heading", { name: "Ask about this episode" })).not.toBeInTheDocument();
	});

	it("refuses an unsupported chart file rather than dropping it", async () => {
		const view = render(<GeminiPodcastStudio />);
		chooseFiles(view.container, file("c.gif", "image/gif"));
		click(generate);
		expect(await screen.findByRole("alert")).toHaveTextContent("c.gif can't be used. Choose a PNG, JPEG or WebP image.");
		expect(fetchMock()).not.toHaveBeenCalled();

		fetchMock().mockResolvedValueOnce(succeed(episode));
		chooseFiles(view.container);
		click(generate);
		await screen.findByText("Hello.");
		expect(sentBody()).not.toHaveProperty("chartImage");
	});

	it("needs a topic of three characters", () => {
		render(<GeminiPodcastStudio defaultTopic="ab" />);
		expect(button(generate)).toBeDisabled();
	});

	it("reports a chart that cannot be read", async () => {
		failFileReads();
		const view = render(<GeminiPodcastStudio />);
		chooseFiles(view.container, file("c.png", "image/png"));
		click(generate);
		expect(await screen.findByRole("alert")).toHaveTextContent("c.png could not be read");
	});

	describeFailures(() => <GeminiPodcastStudio />, generate, "Failed to generate podcast briefing", "Failed to generate podcast");
});

describe("GeminiQuantSimulator", () => {
	const run = /^Calculate$/;
	const sim = {
		interactionId: "sim-1",
		scenarioType: "debt_payoff",
		answer: "Avalanche wins.",
		codeBlocks: [{ language: "python", code: "print(1)" }],
		stdoutBlocks: ["total=1"],
		charts: [{ mimeType: "image/png", base64Data: "QQ==" }],
	};

	it("runs a preset, shows the maths on request and chains a follow-up", async () => {
		fetchMock()
			.mockResolvedValueOnce(succeed(sim))
			.mockResolvedValueOnce(succeed({ ...sim, answer: "Recalculated." }));
		const view = render(<GeminiQuantSimulator />);
		click(/Monte Carlo/);
		chooseFiles(view.container, file("loan.csv", ""));
		click(run);
		expect(button(/Calculating…/)).toBeDisabled();
		await screen.findByText("Avalanche wins.");

		expect(sentBody()).toMatchObject({
			scenarioType: "retirement_monte_carlo",
			attachment: { mimeType: "text/csv", base64Data: ABC_BASE64, fileName: "loan.csv" },
		});
		expect(sentBody()).not.toHaveProperty("previousInteractionId");
		expect(screen.getByRole("img", { name: "Simulation chart 1" })).toBeInTheDocument();
		expect(screen.queryByText("total=1")).not.toBeInTheDocument();
		click(/Show the working/);
		expect(screen.getByText("print(1)")).toBeInTheDocument();
		expect(screen.getByText("total=1")).toBeInTheDocument();
		click(/Hide the working/);
		expect(screen.queryByText("total=1")).not.toBeInTheDocument();

		const followUp = screen.getByLabelText(/Adjust simulation scenario/i);
		type(followUp, "add $150 monthly");
		fireEvent.submit(followUp.closest("form") as HTMLFormElement);
		expect(await screen.findByText("Recalculated.")).toBeInTheDocument();
		expect(sentBody(1)).toMatchObject({ prompt: "add $150 monthly", previousInteractionId: "sim-1" });
		expect(sentBody(1)).not.toHaveProperty("attachment");
		expect(followUp).toHaveValue("");
	});

	it("validates a short follow-up and hides the maths button when there is no code", async () => {
		fetchMock().mockResolvedValueOnce(
			succeed({ ...sim, codeBlocks: [], stdoutBlocks: [], charts: [] }),
		);
		const view = render(<GeminiQuantSimulator />);
		chooseFiles(view.container);
		click(run);
		await screen.findByText("Avalanche wins.");
		expect(screen.queryByRole("button", { name: /Show the working/ })).not.toBeInTheDocument();
		const followUp = screen.getByLabelText(/Adjust simulation scenario/i);
		fireEvent.submit(followUp.closest("form") as HTMLFormElement);
		expect(screen.getByRole("alert")).toHaveTextContent("at least 5 characters");
		expect(fetchMock()).toHaveBeenCalledTimes(1);
	});

	it("disables the run button for a short prompt", () => {
		render(<GeminiQuantSimulator />);
		type(screen.getByLabelText(/Your scenario or question/), "abc");
		expect(button(run)).toBeDisabled();
	});

	it("reports an attachment that cannot be read", async () => {
		failFileReads();
		const view = render(<GeminiQuantSimulator />);
		chooseFiles(view.container, file("loan.pdf", "application/pdf"));
		click(run);
		expect(await screen.findByRole("alert")).toHaveTextContent("Could not read attachment");
	});

	describeFailures(() => <GeminiQuantSimulator />, run, "Failed to execute simulation", "Failed to execute simulation");
});

describe("GeminiVisualStudio", () => {
	const generate = /Create the image/;
	const asset = {
		preset: "goal_poster",
		imageBase64: "cG5n",
		imageMimeType: "image/png",
		svgMarkup: null,
		caption: "Poster ready",
	};

	it("sends preset, size and reference images, then offers the PNG", async () => {
		fetchMock().mockResolvedValueOnce(succeed(asset));
		const view = render(<GeminiVisualStudio />);
		type(screen.getByLabelText(/Image size/), "4K");
		type(screen.getByLabelText(/Aspect ratio/i), "9:16");
		type(screen.getByLabelText(/Describe it/), "  Goal  ");
		chooseFiles(view.container, file("a.png", "image/png"));
		click(generate);
		expect(button(/Creating the image…/)).toBeDisabled();

		expect(await screen.findByRole("img", { name: "Poster ready" })).toHaveAttribute("src", "data:image/png;base64,cG5n");
		expect(sentBody()).toEqual({
			preset: "goal_poster",
			prompt: "Goal",
			aspectRatio: "9:16",
			imageSize: "4K",
			referenceImages: [{ mimeType: "image/png", base64Data: ABC_BASE64 }],
		});
		expect(screen.getByRole("link", { name: /Download PNG/ })).toHaveAttribute("download", "fynvita-goal_poster.png");
		expect(screen.queryByRole("link", { name: /SVG/ })).not.toBeInTheDocument();
		chooseFiles(view.container);
	});

	it("shows only the SVG download when no image came back", async () => {
		fetchMock().mockResolvedValueOnce(succeed({ ...asset, imageBase64: null, svgMarkup: "<svg/>" }));
		render(<GeminiVisualStudio />);
		click(generate);
		expect(await screen.findByRole("link", { name: /Download Layered SVG/ })).toHaveAttribute(
			"href",
			"data:image/svg+xml;charset=utf-8,%3Csvg%2F%3E",
		);
		expect(screen.queryByRole("img", { name: "Poster ready" })).not.toBeInTheDocument();
		expect(sentBody()).not.toHaveProperty("referenceImages");
	});

	it("fits the aspect ratio to the preset and locks it for badges", () => {
		render(<GeminiVisualStudio />);
		const preset = screen.getByLabelText(/What to make/);
		const aspect = screen.getByLabelText(/Aspect ratio/i);
		type(preset, "milestone_badge");
		expect(aspect).toHaveValue("1:1");
		expect(aspect).toBeDisabled();
		type(preset, "svg_infographic");
		expect(aspect).toHaveValue("16:9");
		expect(aspect).toBeEnabled();
		type(preset, "goal_poster");
		expect(aspect).toHaveValue("3:4");
	});

	it("disables generation for a short prompt", () => {
		render(<GeminiVisualStudio defaultPrompt="ab" />);
		expect(button(generate)).toBeDisabled();
	});

	it("refuses an unsupported reference image rather than dropping it", async () => {
		const view = render(<GeminiVisualStudio />);
		chooseFiles(view.container, file("a.png", "image/png"), file("b.gif", "image/gif"));
		click(generate);
		expect(await screen.findByRole("alert")).toHaveTextContent("b.gif can't be used");
		expect(fetchMock()).not.toHaveBeenCalled();
	});

	it("reports a reference image that cannot be read", async () => {
		failFileReads();
		const view = render(<GeminiVisualStudio />);
		chooseFiles(view.container, file("a.png", "image/png"));
		click(generate);
		expect(await screen.findByRole("alert")).toHaveTextContent("a.png could not be read");
	});

	describeFailures(() => <GeminiVisualStudio />, generate, "The image could not be created", "The image could not be created");
});

describe("GeminiResearchPanel", () => {
	const ask = (text: string) => {
		type(screen.getByLabelText(/Financial research query/i), text);
		fireEvent.submit(screen.getByLabelText(/Financial research query/i).closest("form") as HTMLFormElement);
	};
	const deepJob = { mode: "deep", interactionId: "job/1" };
	const poll = async () => {
		await act(async () => {
			await jest.advanceTimersByTimeAsync(4000);
		});
	};
	const startDeep = async () => {
		const view = render(<GeminiResearchPanel />);
		click(/Detailed report/);
		await act(async () => ask("IRA limits"));
		return view;
	};

	it("chains grounded follow-ups to the previous answer", async () => {
		fetchMock()
			.mockResolvedValueOnce(succeed({ mode: "grounded", interactionId: "g1", answer: "First." }))
			.mockResolvedValueOnce(succeed({ mode: "grounded", interactionId: "g2" }));
		render(<GeminiResearchPanel focusArea="taxes" />);
		ask("  Roth limits  ");
		expect(button(/Searching…/)).toBeDisabled();
		expect(button(/PSLF/)).toBeDisabled();
		expect(button(/Detailed report/)).toBeDisabled();
		expect(await screen.findByText("First.")).toBeInTheDocument();
		expect(sentBody()).toEqual({ query: "Roth limits", mode: "grounded", focusArea: "taxes" });
		expect(screen.getByLabelText(/Financial research query/i)).toHaveValue("");
		click(/PSLF/);
		await waitFor(() => expect(screen.getAllByText("Quick answer")).toHaveLength(3));
		expect(sentBody(1)).toMatchObject({ previousInteractionId: "g1" });
	});

	it("rejects a question under three characters", () => {
		render(<GeminiResearchPanel />);
		ask("ab");
		expect(screen.getByRole("alert")).toHaveTextContent("at least 3 characters");
		expect(fetchMock()).not.toHaveBeenCalled();
	});

	it("polls a deep job until the report arrives, riding out transient errors", async () => {
		jest.useFakeTimers();
		fetchMock()
			.mockResolvedValueOnce(succeed(deepJob))
			.mockRejectedValueOnce(new Error("blip"))
			.mockResolvedValueOnce(reply({ success: false }, 502))
			.mockResolvedValueOnce(succeed({ status: "in_progress", report: null, citations: [] }))
			.mockResolvedValueOnce(
				succeed({ status: "completed", report: "Full report.", citations: [{ title: "IRS", url: "https://irs.gov" }] }),
			);
		await startDeep();
		expect(screen.getByText("In progress")).toBeInTheDocument();
		expect(button(/Working on it…/)).toBeDisabled();
		for (let i = 0; i < 4; i++) await poll();

		expect(fetchMock().mock.calls[1][0]).toBe("/api/ai/gemini/research/job%2F1");
		expect(screen.getByText("Full report.")).toBeInTheDocument();
		expect(screen.queryByText("In progress")).not.toBeInTheDocument();
		expect(screen.getByRole("link", { name: /IRS/ })).toHaveAttribute("href", "https://irs.gov");
		expect(button(/Start report/)).toBeEnabled();
		await poll();
		expect(fetchMock()).toHaveBeenCalledTimes(5);
	});

	it("says so when a completed job has no report text", async () => {
		jest.useFakeTimers();
		fetchMock()
			.mockResolvedValueOnce(succeed(deepJob))
			.mockResolvedValueOnce(succeed({ status: "completed", report: null, citations: [] }));
		await startDeep();
		await poll();
		expect(screen.getByRole("alert")).toHaveTextContent("The research finished without a report");
		expect(screen.getByText("Failed")).toBeInTheDocument();
	});

	it("gives up after three failed checks in a row", async () => {
		jest.useFakeTimers();
		fetchMock().mockResolvedValueOnce(succeed(deepJob)).mockResolvedValue(refusal(502, "Provider down."));
		await startDeep();
		for (let i = 0; i < 5; i++) await poll();
		expect(fetchMock()).toHaveBeenCalledTimes(4);
		expect(screen.getByRole("alert")).toHaveTextContent("Provider down.");
		expect(screen.getByText("Lost contact")).toBeInTheDocument();
		expect(button(/Start report/)).toBeInTheDocument();
	});

	it("stops checking after 20 minutes", async () => {
		jest.useFakeTimers();
		fetchMock()
			.mockResolvedValueOnce(succeed(deepJob))
			.mockResolvedValue(succeed({ status: "in_progress", report: null, citations: [] }));
		await startDeep();
		await act(async () => {
			await jest.advanceTimersByTimeAsync(4000 * 310);
		});
		expect(fetchMock()).toHaveBeenCalledTimes(301);
		expect(screen.getByRole("alert")).toHaveTextContent("taking too long");
	});

	it("never starts polling when the page is left before the job starts", async () => {
		jest.useFakeTimers();
		let answer: (value: unknown) => void = () => undefined;
		fetchMock().mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
		const view = await startDeep();
		view.unmount();
		await act(async () => answer(succeed(deepJob)));
		await poll();
		expect(fetchMock()).toHaveBeenCalledTimes(1);
	});

	it.each(["failed", "cancelled", "incomplete"])("reports a %s deep job and stops polling", async (status) => {
		jest.useFakeTimers();
		fetchMock()
			.mockResolvedValueOnce(succeed(deepJob))
			.mockResolvedValueOnce(succeed({ status, report: null, citations: [] }));
		await startDeep();
		await poll();
		expect(screen.getByRole("alert")).toHaveTextContent("The research did not finish. Please try again.");
		await poll();
		expect(fetchMock()).toHaveBeenCalledTimes(2);
	});

	it("shows an immediately finished deep report without polling", async () => {
		jest.useFakeTimers();
		fetchMock().mockResolvedValueOnce(
			succeed({ ...deepJob, status: "completed", report: "Ready now.", citations: [] }),
		);
		await startDeep();
		expect(screen.getByText("Ready now.")).toBeInTheDocument();
		expect(button(/Start report/)).toBeEnabled();
		await poll();
		expect(fetchMock()).toHaveBeenCalledTimes(1);
	});

	it("stops polling on unmount", async () => {
		jest.useFakeTimers();
		fetchMock().mockResolvedValueOnce(succeed(deepJob));
		const view = await startDeep();
		view.unmount();
		await poll();
		expect(fetchMock()).toHaveBeenCalledTimes(1);
	});

	it.each(REFUSALS)("shows the server message on %i", async (status, message) => {
		fetchMock().mockResolvedValueOnce(refusal(status, message));
		render(<GeminiResearchPanel />);
		ask("Roth limits");
		expect(await screen.findByRole("alert")).toHaveTextContent(message);
		expect(button(/^Search$/)).toBeEnabled();
	});

	it("has fallback messages and can switch back to grounded mode", async () => {
		fetchMock().mockResolvedValueOnce(reply({ success: false }, 500)).mockRejectedValueOnce("offline");
		render(<GeminiResearchPanel />);
		click(/Detailed report/);
		click(/Quick answer/);
		ask("Roth limits");
		expect(await screen.findByRole("alert")).toHaveTextContent("The research could not be completed. Please try again.");
		ask("Roth limits");
		await waitFor(() => expect(fetchMock()).toHaveBeenCalledTimes(2));
		expect(await screen.findByRole("alert")).toHaveTextContent("The research could not be completed. Please try again.");
	});
});
