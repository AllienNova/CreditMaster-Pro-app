"use client";

import { useEffect, useState } from "react";
import type { GeminiAvailability, GeminiNeed } from "@/lib/ai/gemini-access";

const NOTHING_AVAILABLE: GeminiAvailability = {
  tools: false,
  documents: false,
  vault: false,
  consent: false,
};

/** Null while loading. A failed read counts as off, like the server's own check. */
export function useGeminiAvailability(): GeminiAvailability | null {
  const [available, setAvailable] = useState<GeminiAvailability | null>(null);

  useEffect(() => {
    let current = true;
    const load = async () => {
      let next = NOTHING_AVAILABLE;
      try {
        const response = await fetch("/api/ai/gemini/status");
        const body: { data?: GeminiAvailability } = await response.json();
        if (response.ok && body.data) next = body.data;
      } catch {
        // Offline or signed out: leave the tools off.
      }
      if (current) setAvailable(next);
    };
    void load();
    return () => {
      current = false;
    };
  }, []);

  return available;
}

export function isGeminiToolOn(available: GeminiAvailability | null, need?: GeminiNeed): boolean {
  return Boolean(available?.tools && (!need || available[need]));
}
