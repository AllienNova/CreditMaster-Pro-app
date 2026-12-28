"use client";

/**
 * Loads one screen's data once the signed-in user is known.
 *
 * `load` must be stable (a module-level function or useCallback). The effect is
 * keyed on the user id, not the user object, which useAuth may recreate.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/hooks/useAuth";

export async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return (await response.json()) as T;
}

export function useLoad<T>(load: () => Promise<T>) {
  const { user } = useAuth();
  const userId = user?.id;
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  // Only the newest request may write: an older, slower answer must not replace
  // the figures for the option chosen since.
  const latest = useRef(0);

  const reload = useCallback(async () => {
    if (!userId) return;

    const request = ++latest.current;
    const isCurrent = () => request === latest.current;
    setLoading(true);
    setFailed(false);
    try {
      const next = await load();
      if (isCurrent()) setData(next);
    } catch (error) {
      console.error("Failed to load:", error);
      if (isCurrent()) setFailed(true);
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [userId, load]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, loading, failed, reload };
}
