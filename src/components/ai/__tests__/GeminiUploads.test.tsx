import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import GeminiDocumentScanner from "../GeminiDocumentScanner";
import GeminiCreditEvidenceVault from "../GeminiCreditEvidenceVault";
import GeminiMorningBrief from "../GeminiMorningBrief";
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
afterAll(() => {
	global.fetch = originalFetch;
});

const button = (name: RegExp) => screen.getByRole("button", { name });

describe("GeminiDocumentScanner", () => {
	const extraction = {
		summary: "Collection notice from Acme.",
		issuerOrMerchant: "Acme",
		documentDate: null,
		dueDate: "2026-12-01",
		totalAmount: "$420.00",
		aprPercent: null,
		accountLast4: "4821",
		lineItems: [],
		potentialIssues: ["Duplicate late fee"],
		recommendedNextStep: "Request validation",
		educationalDisclaimer: "Check figures against the original.",
	};
	const signal = (probability: number) => ({ probability, confidence: 0.9 });

	const scan = (upload = file("notice.pdf", "application/pdf")) => {
		const view = render(<GeminiDocumentScanner />);
		chooseFiles(view.container, upload);
		fireEvent.click(button(/Read this document/));
		return view;
	};

	it("sends the file and goal, then shows figures, scores and next actions", async () => {
		fetchMock().mockResolvedValueOnce(
			succeed({
				extraction,
				triage: {
					documentCategory: "collection_notice",
					categoryConfidence: 0.82,
					containsBillingOrReportingError: signal(0.71),
					fcraDisputeViable: signal(0.4),
					taxDeductibleCandidate: signal(0.05),
					urgencyLevel: { score: 3, confidence: 0.8 },
				},
				triageWarning: "Scores are estimates.",
				routedActions: [
					{ id: "a1", label: "Start a dispute", reason: "Fee looks duplicated", href: "/disputes", priority: "high" },
				],
			}),
		);
		const view = render(<GeminiDocumentScanner />);
		chooseFiles(view.container, file("notice.pdf", "application/pdf"));
		type(screen.getByLabelText(/What do you want checked/i), "  duplicate fees  ");
		fireEvent.click(button(/Read this document/));
		expect(button(/Reading…/)).toBeDisabled();

		expect(await screen.findByText(extraction.summary)).toBeInTheDocument();
		expect(fetchMock().mock.calls[0][0]).toBe("/api/ai/gemini/analyze-document");
		expect(sentBody()).toEqual({
			mimeType: "application/pdf",
			base64Data: ABC_BASE64,
			fileName: "notice.pdf",
			userGoal: "duplicate fees",
		});
		expect(screen.getByText("••4821")).toBeInTheDocument();
		expect(screen.getByText("Duplicate late fee")).toBeInTheDocument();
		expect(screen.getByText(/Category: collection notice \(82%\)/)).toBeInTheDocument();
		for (const pct of ["71%", "40%", "5%"]) expect(screen.getByText(pct)).toBeInTheDocument();
		expect(screen.getByText("Scores are estimates.")).toBeInTheDocument();
		expect(screen.getByRole("link", { name: /Start a dispute/ })).toHaveAttribute("href", "/disputes");
		expect(button(/Read this document/)).toBeEnabled();
	});

	it("shows dashes for missing figures and no triage or issue blocks", async () => {
		fetchMock().mockResolvedValueOnce(
			succeed({
				extraction: {
					...extraction,
					issuerOrMerchant: null,
					totalAmount: null,
					dueDate: null,
					accountLast4: null,
					potentialIssues: [],
				},
				triage: null,
				routedActions: [],
			}),
		);
		scan();
		expect(await screen.findByText(extraction.summary)).toBeInTheDocument();
		expect(screen.getAllByText("—")).toHaveLength(4);
		expect(screen.queryByText(/Check these/)).not.toBeInTheDocument();
		expect(screen.queryByText(/What it might be/)).not.toBeInTheDocument();
	});

	it("rejects an unsupported type without calling the server, until a new file is chosen", () => {
		const view = scan(file("notes.txt", "text/plain"));
		expect(screen.getByRole("alert")).toHaveTextContent("Unsupported file type");
		expect(fetchMock()).not.toHaveBeenCalled();
		chooseFiles(view.container, file("ok.png", "image/png"));
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
		chooseFiles(view.container);
		expect(button(/Read this document/)).toBeDisabled();
	});

	it.each(REFUSALS)("shows the server message on %i", async (status, message) => {
		fetchMock().mockResolvedValueOnce(refusal(status, message));
		scan();
		expect(await screen.findByRole("alert")).toHaveTextContent(message);
		expect(button(/Read this document/)).toBeEnabled();
	});

	it("reports failure when the refusal has no message or the request is lost", async () => {
		fetchMock().mockResolvedValueOnce(reply({ success: false }, 500)).mockRejectedValueOnce("offline");
		scan();
		expect(await screen.findByRole("alert")).toHaveTextContent("Document analysis failed");
		fireEvent.click(button(/Read this document/));
		expect(await screen.findByText("Failed to analyze document")).toBeInTheDocument();
	});

	it("reports a file that cannot be read", async () => {
		failFileReads();
		scan();
		expect(await screen.findByRole("alert")).toHaveTextContent("Could not read file");
		expect(fetchMock()).not.toHaveBeenCalled();
	});
});

describe("GeminiCreditEvidenceVault", () => {
	const evidence = {
		sourceMode: "bureau_pdf",
		resolutionUsed: "low",
		extraction: { summary: "Two tradelines differ.", bureauOrCollector: null },
		triage: { discrepancyType: "balance_mismatch", discrepancyConfidence: 0.66 },
	};

	const analyze = (upload = file("report.pdf", "application/pdf")) => {
		const view = render(<GeminiCreditEvidenceVault />);
		chooseFiles(view.container, upload);
		fireEvent.click(button(/Read this document/));
		return view;
	};

	it("sends the chosen mode, note and vault choice, then shows the evidence", async () => {
		fetchMock().mockResolvedValueOnce(succeed(evidence));
		const view = render(<GeminiCreditEvidenceVault />);
		expect(button(/Read this document/)).toBeDisabled();
		fireEvent.click(button(/Credit report PDF/));
		chooseFiles(view.container, file("report.pdf", ""));
		type(screen.getByLabelText(/What should we look for/), " check dates ");
		fireEvent.click(screen.getByRole("checkbox"));
		fireEvent.click(button(/Read this document/));
		expect(button(/Reading…/)).toBeDisabled();

		expect(await screen.findByText("Two tradelines differ.")).toBeInTheDocument();
		expect(sentBody()).toEqual({
			sourceMode: "bureau_pdf",
			mimeType: "application/pdf",
			base64Data: ABC_BASE64,
			fileName: "report.pdf",
			userNote: "check dates",
			indexIntoVault: false,
		});
		expect(screen.getByRole("heading", { name: "What we found" })).toBeInTheDocument();
		expect(screen.getByText(/balance mismatch \(\s*66\s*%\s*confidence\)/)).toBeInTheDocument();
	});

	it("names the collector and omits the signal when there is no triage", async () => {
		fetchMock().mockResolvedValueOnce(
			succeed({ ...evidence, extraction: { summary: "Letter.", bureauOrCollector: "Equifax" }, triage: null }),
		);
		const view = render(<GeminiCreditEvidenceVault />);
		fireEvent.click(button(/Credit report PDF/));
		fireEvent.click(button(/Photo of a letter/));
		chooseFiles(view.container, file("mail.png", "image/png"));
		fireEvent.click(button(/Read this document/));
		expect(await screen.findByRole("heading", { name: "Equifax" })).toBeInTheDocument();
		expect(screen.queryByText(/Possible issue/)).not.toBeInTheDocument();
		expect(sentBody()).toMatchObject({ sourceMode: "physical_mail_photo", indexIntoVault: true });
		chooseFiles(view.container);
		expect(button(/Read this document/)).toBeDisabled();
	});

	it.each(REFUSALS)("shows the server message on %i for analysis and search", async (status, message) => {
		fetchMock().mockResolvedValue(refusal(status, message));
		analyze();
		expect(await screen.findByRole("alert")).toHaveTextContent(message);
		fireEvent.click(button(/^Search$/));
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
		expect(await screen.findByRole("alert")).toHaveTextContent(message);
	});

	it("has fallback messages for both actions", async () => {
		fetchMock()
			.mockResolvedValueOnce(reply({ success: false }, 500))
			.mockRejectedValueOnce("offline")
			.mockResolvedValueOnce(reply({ success: false }, 500))
			.mockRejectedValueOnce("offline");
		analyze();
		expect(await screen.findByText("Failed to analyze credit evidence")).toBeInTheDocument();
		fireEvent.click(button(/Read this document/));
		await waitFor(() => expect(fetchMock()).toHaveBeenCalledTimes(2));
		expect(await screen.findByText("Failed to analyze credit evidence")).toBeInTheDocument();
		fireEvent.click(button(/^Search$/));
		expect(await screen.findByText("Failed to query evidence vault")).toBeInTheDocument();
		fireEvent.click(button(/^Search$/));
		await waitFor(() => expect(fetchMock()).toHaveBeenCalledTimes(4));
		expect(await screen.findByText("Failed to query evidence vault")).toBeInTheDocument();
	});

	it("encodes the query and shows a match score only when there is one", async () => {
		fetchMock().mockResolvedValueOnce(
			succeed({
				mode: "list",
				items: [
					{ id: "1", title: "Receipt", modality: "image", summary: "Signed", tags: [], similarity: 0.5 },
					{ id: "2", title: "Call note", modality: "text", summary: "Stalled", tags: [] },
				],
			}),
		);
		render(<GeminiCreditEvidenceVault />);
		type(screen.getByLabelText("Search saved documents"), " a&b c ");
		fireEvent.click(button(/^Search$/));
		expect(button(/Searching…/)).toBeDisabled();
		expect(await screen.findByText("Call note")).toBeInTheDocument();
		expect(fetchMock().mock.calls[0][0]).toBe("/api/ai/gemini/vault?q=a%26b%20c");
		expect(screen.getAllByText(/Match/)).toHaveLength(1);
		expect(screen.getByText(/Match 50%/)).toBeInTheDocument();
	});
});

describe("saved document search", () => {
	it("says so when nothing matches", async () => {
		fetchMock().mockResolvedValueOnce(succeed({ mode: "search", items: [] }));
		render(<GeminiCreditEvidenceVault />);
		expect(screen.queryByText("No saved documents matched.")).not.toBeInTheDocument();
		fireEvent.click(button(/^Search$/));
		expect(await screen.findByText("No saved documents matched.")).toBeInTheDocument();
	});
});

describe("GeminiMorningBrief", () => {
	const brief = {
		tickers: ["NVDA", "TSLA"],
		model: "m",
		summary: "Ranges computed.",
		catalysts: "",
		citations: [],
		codeBlocks: [],
		stdoutBlocks: [],
		charts: [],
		triage: null,
	};
	const generate = () => fireEvent.click(button(/Prepare the brief/));

	it("normalises tickers, classifies up to three attachments and shows charts", async () => {
		fetchMock().mockResolvedValueOnce(
			succeed({
				...brief,
				catalysts: "CPI on Friday.",
				charts: [{ mimeType: "image/png", base64Data: "QQ==" }],
			}),
		);
		const view = render(<GeminiMorningBrief />);
		type(screen.getByLabelText(/Tickers/i), "nvda, tsla");
		type(screen.getByLabelText(/Research focus/i), " earnings ");
		fireEvent.click(screen.getByRole("checkbox"));
		chooseFiles(
			view.container,
			file("clip.mp4", "video/mp4"),
			file("chart.png", "image/png"),
			file("PRICES.CSV", ""),
			file("ignored.pdf", "application/pdf"),
		);
		generate();
		expect(button(/Preparing the brief…/)).toBeDisabled();

		expect(await screen.findByText("Ranges computed.")).toBeInTheDocument();
		expect(sentBody()).toMatchObject({
			tickers: ["NVDA", "TSLA"],
			focusPrompt: "earnings",
			escalateToCarbon: true,
			attachments: [
				{ kind: "video", mimeType: "video/mp4", base64Data: ABC_BASE64, fileName: "clip.mp4" },
				{ kind: "image", mimeType: "image/png", base64Data: ABC_BASE64, fileName: "chart.png" },
				{ kind: "csv", mimeType: "application/octet-stream", base64Data: ABC_BASE64, fileName: "PRICES.CSV" },
			],
		});
		expect((sentBody().attachments as unknown[]).length).toBe(3);
		expect(screen.getByText("CPI on Friday.")).toBeInTheDocument();
		expect(screen.getByRole("img", { name: "Chart 1 for this brief" })).toHaveAttribute("src", "data:image/png;base64,QQ==");
		expect(screen.queryByText(/Market conditions:/)).not.toBeInTheDocument();
	});

	it("sends other files as documents and shows the volatility regime", async () => {
		fetchMock().mockResolvedValueOnce(
			succeed({ ...brief, triage: { volatilityRegime: "high_vol", regimeConfidence: 0.6 } }),
		);
		const view = render(<GeminiMorningBrief />);
		chooseFiles(view.container, file("10q.pdf", "application/pdf"));
		generate();
		expect(await screen.findByText(/Market conditions: high vol \(60%\)/)).toBeInTheDocument();
		expect(sentBody()).toMatchObject({ attachments: [{ kind: "document" }] });
	});

	it("needs a ticker", () => {
		render(<GeminiMorningBrief />);
		type(screen.getByLabelText(/Tickers/i), " , ");
		generate();
		expect(screen.getByRole("alert")).toHaveTextContent("at least one ticker");
		expect(fetchMock()).not.toHaveBeenCalled();
	});

	it.each(REFUSALS)("shows the server message on %i", async (status, message) => {
		fetchMock().mockResolvedValueOnce(refusal(status, message));
		render(<GeminiMorningBrief />);
		generate();
		expect(await screen.findByRole("alert")).toHaveTextContent(message);
		expect(button(/Prepare the brief/)).toBeEnabled();
	});

	it("has fallback messages", async () => {
		fetchMock().mockResolvedValueOnce(reply({ success: false }, 500)).mockRejectedValueOnce("offline");
		render(<GeminiMorningBrief />);
		generate();
		expect(await screen.findByRole("alert")).toHaveTextContent("Failed to generate morning brief");
		generate();
		await waitFor(() => expect(fetchMock()).toHaveBeenCalledTimes(2));
		expect(await screen.findByRole("alert")).toHaveTextContent("Failed to generate morning brief");
	});

	it("opens and closes the screen co-pilot", () => {
		render(<GeminiMorningBrief />);
		type(screen.getByLabelText(/Tickers/i), "");
		fireEvent.click(button(/Talk through a chart on screen/));
		expect(screen.getByRole("heading", { name: "Screen helper" })).toBeInTheDocument();
		fireEvent.click(button(/Hide screen helper/));
		expect(screen.queryByRole("heading", { name: "Screen helper" })).not.toBeInTheDocument();
	});
});
