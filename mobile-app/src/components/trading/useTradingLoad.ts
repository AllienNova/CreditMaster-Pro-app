/**
 * Loading one thing for a trading screen, and remembering what happened.
 *
 * The API client reports a failure as `{ success: false }` and does not throw,
 * and the trading store's loaders ignore it, so a failed load used to look
 * exactly like an empty account. Here a failure is a state of its own, with
 * the server's words, and `reload` to try again.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { ApiResponse } from "../../services/api/types";

export interface TradingLoad<T> {
  status: "loading" | "error" | "ready";
  data: T | null;
  /** Why the last load failed. Set with `ready` too, when a reload failed and the old data is kept. */
  message: string | null;
  /** The failure's code, e.g. "HTTP_404". */
  code: string | null;
  refreshing: boolean;
  /** Load again, showing the loading state unless there is data to keep. */
  reload: () => Promise<void>;
  /** Load again from a pull to refresh. */
  refresh: () => Promise<void>;
}

type State<T> = Pick<TradingLoad<T>, "status" | "data" | "message" | "code">;

/** `load` must be stable (useCallback): a new one means a new thing to load. */
export function useTradingLoad<T>(
  load: () => Promise<ApiResponse<T>>,
  fallbackMessage = "The trading service did not answer. Check your connection and try again.",
): TradingLoad<T> {
  const [state, setState] = useState<State<T>>({
    status: "loading",
    data: null,
    message: null,
    code: null,
  });
  const [refreshing, setRefreshing] = useState(false);
  // Only the newest request may write: a slow answer for the last symbol must
  // not land on this one.
  const latest = useRef(0);

  const run = useCallback(
    async (keepData: boolean) => {
      const request = ++latest.current;
      setState((prev) =>
        keepData && prev.data !== null
          ? prev
          : { status: "loading", data: null, message: null, code: null },
      );

      let res: ApiResponse<T>;
      try {
        res = await load();
      } catch {
        res = { success: false };
      }
      if (request !== latest.current) return;

      if (res.success && res.data !== undefined) {
        setState({ status: "ready", data: res.data, message: null, code: null });
        return;
      }
      const message = res.error?.message ?? res.message ?? fallbackMessage;
      const code = res.error?.code ?? null;
      setState((prev) => ({
        status: prev.data !== null ? "ready" : "error",
        data: prev.data,
        message,
        code,
      }));
    },
    [load, fallbackMessage],
  );

  useEffect(() => {
    void run(false);
    return () => {
      latest.current += 1;
    };
  }, [run]);

  const reload = useCallback(() => run(true), [run]);
  const refresh = useCallback(async () => {
    setRefreshing(true);
    await run(true);
    setRefreshing(false);
  }, [run]);

  return { ...state, refreshing, reload, refresh };
}
