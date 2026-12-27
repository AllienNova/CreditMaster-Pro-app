"use client";

import { useEffect, useState, type ComponentType } from "react";
import { Icon } from "@/components/ui/Icon";
import AIChat from "@/components/aiml/AIChat";
import CreditAnalyzer from "@/components/aiml/CreditAnalyzer";
import DisputeGenerator from "@/components/aiml/DisputeGenerator";
import LoanStrategyCalculator from "@/components/aiml/LoanStrategyCalculator";
import GeminiCallShield from "@/components/ai/GeminiCallShield";
import GeminiCreditEvidenceVault from "@/components/ai/GeminiCreditEvidenceVault";
import GeminiDocumentScanner from "@/components/ai/GeminiDocumentScanner";
import GeminiLiveCoach from "@/components/ai/GeminiLiveCoach";
import GeminiMorningBrief from "@/components/ai/GeminiMorningBrief";
import GeminiPodcastStudio from "@/components/ai/GeminiPodcastStudio";
import GeminiQuantSimulator from "@/components/ai/GeminiQuantSimulator";
import GeminiResearchPanel from "@/components/ai/GeminiResearchPanel";
import GeminiVisualStudio from "@/components/ai/GeminiVisualStudio";
import { isGeminiToolOn, useGeminiAvailability } from "@/hooks/useGeminiAvailability";
import type { GeminiNeed } from "@/lib/ai/gemini-access";
import { TaskType } from "@/lib/model-router-types";

interface AiTool {
  id: string;
  name: string;
  description: string;
  icon: string;
  Tool: ComponentType;
  /** Set for tools that stay hidden until the server switches them on. */
  gemini?: { need?: GeminiNeed };
}

function ChatTool() {
  return (
    <div className="h-[600px]">
      <AIChat taskType={TaskType.GENERAL_CHAT} />
    </div>
  );
}

const TOOLS: readonly AiTool[] = [
  {
    id: "chat",
    name: "Chat",
    description: "Ask about credit, budgeting, debt, investing, loans or taxes",
    icon: "chat",
    Tool: ChatTool,
  },
  {
    id: "dispute",
    name: "Dispute letters",
    description: "Draft a letter to review and send yourself",
    icon: "document-text",
    Tool: DisputeGenerator,
  },
  {
    id: "analyzer",
    name: "Credit analyzer",
    description: "See what is helping and hurting your credit",
    icon: "chart-bar",
    Tool: CreditAnalyzer,
  },
  {
    id: "loan",
    name: "Loan strategy",
    description: "Compare student loan repayment and forgiveness options",
    icon: "banknotes",
    Tool: LoanStrategyCalculator,
  },
  {
    id: "live",
    name: "Voice coach",
    description: "Talk through a money question out loud",
    icon: "microphone",
    Tool: GeminiLiveCoach,
    gemini: {},
  },
  {
    id: "research",
    name: "Research",
    description: "Answers from the web, with links to the sources",
    icon: "sparkles",
    Tool: GeminiResearchPanel,
    gemini: {},
  },
  {
    id: "scanner",
    name: "Document scanner",
    description: "Pull the amounts and dates out of a bill or statement",
    icon: "document-text",
    Tool: GeminiDocumentScanner,
    gemini: { need: "documents" },
  },
  {
    id: "evidence_vault",
    name: "Credit evidence",
    description: "Read a credit report or a letter from a bureau or collector",
    icon: "document-text",
    Tool: GeminiCreditEvidenceVault,
    gemini: { need: "documents" },
  },
  {
    id: "calls",
    name: "Call notes",
    description: "Turn a call with a lender or collector into a transcript",
    icon: "microphone",
    Tool: GeminiCallShield,
    gemini: {},
  },
  {
    id: "simulator",
    name: "Simulator",
    description: "Test a debt, refinance or retirement scenario",
    icon: "chart-bar",
    Tool: GeminiQuantSimulator,
    gemini: {},
  },
  {
    id: "morning_brief",
    name: "Morning brief",
    description: "Review filings, charts and news for your tickers",
    icon: "chart-bar",
    Tool: GeminiMorningBrief,
    gemini: {},
  },
  {
    id: "podcast",
    name: "Podcast",
    description: "Listen to your financial summary",
    icon: "microphone",
    Tool: GeminiPodcastStudio,
    gemini: {},
  },
  {
    id: "visual",
    name: "Goal posters",
    description: "Make an image of a goal or milestone",
    icon: "sparkles",
    Tool: GeminiVisualStudio,
    gemini: {},
  },
];

export default function AIToolsPage() {
  const [chosenId, setChosenId] = useState(TOOLS[0].id);
  const available = useGeminiAvailability();

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("tool");
    if (requested && TOOLS.some((tool) => tool.id === requested)) setChosenId(requested);
  }, []);

  const shown = TOOLS.filter((tool) => !tool.gemini || isGeminiToolOn(available, tool.gemini.need));
  // A link to a tool that is off still opens it, and its own notice explains why.
  const active = TOOLS.find((tool) => tool.id === chosenId) ?? TOOLS[0];

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-900">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <h1 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-white">AI tools</h1>
        <p className="mt-2 max-w-prose text-base text-gray-600 dark:text-slate-300">
          Everything here is a draft or an estimate. Check the numbers before you act on them.
        </p>

        <div role="group" aria-label="Choose a tool" className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {shown.map((tool) => {
            const selected = tool.id === active.id;
            return (
              <button
                key={tool.id}
                type="button"
                aria-pressed={selected}
                onClick={() => setChosenId(tool.id)}
                className={`flex items-start gap-3 rounded-lg border p-4 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 ${
                  selected
                    ? "border-emerald-700 bg-emerald-50 dark:border-emerald-500 dark:bg-emerald-950/40"
                    : "border-gray-200 bg-white hover:border-gray-400 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-slate-500"
                }`}
              >
                <Icon name={tool.icon} className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                <span>
                  <span className="block font-semibold text-gray-900 dark:text-white">{tool.name}</span>
                  <span className="mt-1 block text-sm text-gray-600 dark:text-slate-300">
                    {tool.description}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        <section
          aria-label={active.name}
          className="mt-6 overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-slate-700 dark:bg-slate-800"
        >
          <active.Tool key={active.id} />
        </section>
      </div>
    </div>
  );
}
