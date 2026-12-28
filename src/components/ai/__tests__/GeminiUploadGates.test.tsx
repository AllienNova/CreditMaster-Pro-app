import { render, screen, waitFor } from "@testing-library/react";
import type { ComponentType } from "react";
import GeminiCallShield from "../GeminiCallShield";
import GeminiCreditEvidenceVault from "../GeminiCreditEvidenceVault";
import GeminiMorningBrief from "../GeminiMorningBrief";
import GeminiPodcastStudio from "../GeminiPodcastStudio";
import GeminiQuantSimulator from "../GeminiQuantSimulator";
import GeminiVisualStudio from "../GeminiVisualStudio";
import { fetchMock, succeed } from "./utils/geminiHarness";

/** The real availability hook, so these fail if a tool stops reading its switches. */
const originalFetch = global.fetch;
beforeEach(() => {
	global.fetch = jest.fn();
});
afterAll(() => {
	global.fetch = originalFetch;
});

const open = async (Tool: ComponentType, off: "documents" | "vault" | null) => {
	fetchMock().mockResolvedValue(
		succeed({ tools: true, documents: off !== "documents", vault: off !== "vault", consent: true }),
	);
	const view = render(<Tool />);
	await waitFor(() => expect(screen.queryByText(/Checking what is available/)).not.toBeInTheDocument());
	return view.container.querySelector('input[type="file"]');
};

const TOOLS: Array<[string, ComponentType]> = [
	["morning brief", GeminiMorningBrief],
	["podcast", GeminiPodcastStudio],
	["calculator", GeminiQuantSimulator],
	["poster maker", GeminiVisualStudio],
	["call notes", GeminiCallShield],
];

it.each(TOOLS)("offers no file upload in the %s while document reading is off", async (_name, Tool) => {
	expect(await open(Tool, "documents")).toBeNull();
	expect(screen.queryByText("This tool isn't available yet")).not.toBeInTheDocument();
});

it.each(TOOLS)("offers a file upload in the %s when it is on", async (_name, Tool) => {
	expect(await open(Tool, null)).not.toBeNull();
});

it("goes straight to live captions when recordings cannot be uploaded", async () => {
	await open(GeminiCallShield, "documents");
	expect(screen.getByRole("button", { name: /Start captions/ })).toBeInTheDocument();
	expect(screen.queryByRole("button", { name: /Upload a recording/ })).not.toBeInTheDocument();
});

it("hides saving and searching while the vault is off", async () => {
	expect(await open(GeminiCreditEvidenceVault, "vault")).not.toBeNull();
	expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
	expect(screen.queryByLabelText("Search saved documents")).not.toBeInTheDocument();
});
