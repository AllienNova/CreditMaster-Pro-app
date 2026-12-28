"use client";

import { useCallback, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

const FALLBACK_ERROR = "Something went wrong. Please try again.";

/**
 * One request to a tax route, with its loading and error state. A failed
 * request leaves no old answer on screen beside the error.
 */
export function useTaxRequest<T>() {
  const router = useRouter();
  const pathname = usePathname();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const send = useCallback(
    async (url: string, options?: RequestInit): Promise<T | null> => {
      setIsLoading(true);
      setError(null);
      setData(null);
      try {
        const response = await fetch(url, options);
        if (response.status === 401) {
          router.push(
            `/auth/login?redirect=${encodeURIComponent(pathname ?? "/tax")}`,
          );
          return null;
        }
        const body = await response.json();
        if (!response.ok) {
          setError(body.message ?? body.error ?? FALLBACK_ERROR);
          return null;
        }
        setData(body);
        return body;
      } catch {
        setError(FALLBACK_ERROR);
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    [router, pathname],
  );

  const post = useCallback(
    (url: string, body: unknown) =>
      send(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    [send],
  );

  return { data, error, isLoading, send, post };
}
