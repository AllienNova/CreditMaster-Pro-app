/**
 * Which Gemini tools the server would accept calls for right now.
 *
 * They are off until the owner switches them on, so screens ask before
 * offering one. A failed read counts as off, like the server's own check.
 */

import { useEffect, useState } from "react";
import { geminiApi, type GeminiAvailability } from "../services/api/gemini";

const NOTHING_AVAILABLE: GeminiAvailability = {
  tools: false,
  documents: false,
  vault: false,
  consent: false,
};

/** Null while loading. */
export function useGeminiAvailability(): GeminiAvailability | null {
  const [available, setAvailable] = useState<GeminiAvailability | null>(null);

  useEffect(() => {
    let current = true;
    const load = async () => {
      let next = NOTHING_AVAILABLE;
      try {
        const res = await geminiApi.getAvailability();
        if (res.success && res.data) next = res.data;
      } catch {
        // Offline: leave the tools off.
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
