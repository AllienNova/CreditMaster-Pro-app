"use client";

/**
 * Shows a Gemini tool only when the server would accept its calls, so nobody
 * fills in a form that can only be refused.
 */

import { createContext, useContext, type ComponentType, type ReactNode } from "react";
import Link from "next/link";
import { isGeminiToolOn, useGeminiAvailability } from "@/hooks/useGeminiAvailability";
import type { GeminiAvailability, GeminiNeed } from "@/lib/ai/gemini-access";

function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="p-6 sm:p-8">
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white">{title}</h2>
      <div className="mt-2 max-w-prose text-base text-gray-600 dark:text-slate-300">{children}</div>
    </div>
  );
}

const linkClass =
  "mt-4 inline-flex min-h-11 items-center font-semibold text-emerald-700 underline underline-offset-4 dark:text-emerald-400";

/** What the server said is on, for the tool inside the gate. */
const GateContext = createContext<GeminiAvailability | null>(null);

function GeminiGate({ need, children }: { need?: GeminiNeed; children: ReactNode }) {
  const available = useGeminiAvailability();

  if (!available) {
    return (
      <div role="status" className="p-6 sm:p-8 text-base text-gray-600 dark:text-slate-300">
        Checking what is available…
      </div>
    );
  }
  if (!isGeminiToolOn(available, need)) {
    return (
      <Notice title="This tool isn't available yet">
        <p>We&apos;ll add it to AI tools when it is ready to use.</p>
        <Link href="/ai-tools" className={linkClass}>
          See the tools you can use now
        </Link>
      </Notice>
    );
  }
  if (!available.consent) {
    return (
      <Notice title="Turn on AI processing to use this tool">
        <p>
          It sends what you type, upload or say to Google to be processed. You can switch this off
          again at any time.
        </p>
        <Link href="/settings/privacy" className={linkClass}>
          Open Privacy settings
        </Link>
      </Notice>
    );
  }
  return <GateContext.Provider value={available}>{children}</GateContext.Provider>;
}

/** Whether part of a tool that is already open may be used, e.g. adding a file. */
export function useAllowed(need: GeminiNeed): boolean {
  return isGeminiToolOn(useContext(GateContext), need);
}

export function IfAllowed({ need, children }: { need: GeminiNeed; children: ReactNode }) {
  return useAllowed(need) ? <>{children}</> : null;
}

/** Wraps a tool so every page that shows it gets the same checks. */
export function gated<Props extends object>(Tool: ComponentType<Props>, need?: GeminiNeed) {
  function GatedTool(props: Props) {
    return (
      <GeminiGate need={need}>
        <Tool {...props} />
      </GeminiGate>
    );
  }
  GatedTool.displayName = `Gated(${Tool.displayName ?? Tool.name})`;
  return GatedTool;
}

/** For panels inside a larger page: leaves nothing behind when the tool is off. */
export function WhenGeminiOn({ need, children }: { need?: GeminiNeed; children: ReactNode }) {
  return isGeminiToolOn(useGeminiAvailability(), need) ? <>{children}</> : null;
}
