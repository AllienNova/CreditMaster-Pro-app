/**
 * Each Gemini tool is shown on /ai-tools when the server says it is available
 * and replaced by a notice when it is not. The tools' former pages forward to it.
 */
import { render, screen, waitFor } from "@testing-library/react";
import { redirect } from "next/navigation";
import AIToolsPage from "../ai-tools/page";
import PodcastPage from "../ai-tools/podcast/page";
import SimulatorPage from "../ai-tools/simulator/page";
import TranscriberPage from "../ai-tools/transcriber/page";
import VisualStudioPage from "../ai-tools/visual-studio/page";
import CreditCallsPage from "../credit/calls/page";
import MorningBriefPage from "../investments/morning-brief/page";
import ScannerPage from "../investments/scanner/page";

jest.mock("next/navigation", () => ({
  redirect: jest.fn(),
  useRouter: () => ({ push: () => undefined }),
}));

const OFF_NOTICE = "This tool isn't available yet";

const tools: Array<[string, RegExp]> = [
  ["podcast", /Money Briefing Podcast/],
  ["simulator", /Money Scenario Calculator/],
  ["calls", /Lender and Collector Call Notes/],
  ["visual", /Goal Poster Maker/],
  ["morning_brief", /Morning Market Brief/],
  ["evidence_vault", /Credit letters and reports/],
];

const formerPages: Array<[string, () => unknown, string]> = [
  ["/ai-tools/podcast", PodcastPage, "podcast"],
  ["/ai-tools/simulator", SimulatorPage, "simulator"],
  ["/ai-tools/transcriber", TranscriberPage, "calls"],
  ["/ai-tools/visual-studio", VisualStudioPage, "visual"],
  ["/credit/calls", CreditCallsPage, "calls"],
  ["/investments/morning-brief", MorningBriefPage, "morning_brief"],
  ["/investments/scanner", ScannerPage, "morning_brief"],
];

const originalFetch = global.fetch;

function openTool(id: string, on: boolean): void {
  window.history.replaceState(null, "", `/ai-tools?tool=${id}`);
  global.fetch = jest.fn(async () => ({
    ok: true,
    json: async () => ({ data: { tools: on, documents: on, vault: on, consent: on } }),
  })) as unknown as typeof fetch;
  render(<AIToolsPage />);
}

afterEach(() => {
  window.history.replaceState(null, "", "/");
  global.fetch = originalFetch;
});

describe.each(tools)("%s tool", (id, heading) => {
  it("opens from its link when Gemini is available", async () => {
    openTool(id, true);
    expect(await screen.findByRole("heading", { name: heading })).toBeInTheDocument();
  });

  it("is replaced by a notice when Gemini is off", async () => {
    openTool(id, false);
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: OFF_NOTICE })).toBeInTheDocument(),
    );
    expect(screen.queryByRole("heading", { name: heading })).not.toBeInTheDocument();
  });
});

it.each(formerPages)("%s forwards to a tool that exists", (_path, Page, id) => {
  Page();
  expect(redirect).toHaveBeenCalledWith(`/ai-tools?tool=${id}`);
  expect(tools.map(([known]) => known)).toContain(id);
});
