import { useCallback, useEffect, useState } from "react";

/**
 * Runs `load` when the screen opens and when it changes. `hasLoaded` stays
 * false until the first run ends, so a screen never shows "nothing here"
 * before it has asked. `load` must be stable (useCallback).
 */
export function useScreenLoad(load: () => Promise<unknown>) {
  const [hasLoaded, setHasLoaded] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    void load().finally(() => {
      if (isCurrent) setHasLoaded(true);
    });
    return () => {
      isCurrent = false;
    };
  }, [load]);

  const refresh = useCallback(async () => {
    setIsRefreshing(true);
    await load();
    setIsRefreshing(false);
  }, [load]);

  return { hasLoaded, isRefreshing, refresh };
}
