"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AdminHeader,
  LoadFailed,
  LoadingNotice,
  Notice,
} from "@/components/admin/AdminUI";

/*
 * Nothing writes system logs yet, and the route says so. An empty table here
 * would read as "all quiet", so the page shows the route's own sentence and no
 * counters, filters or export for rows that cannot exist. Build those with the
 * log writer, against its real columns.
 */
export default function AdminLogsPage() {
  const [message, setMessage] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setMessage(null);
    setFailed(false);
    try {
      const response = await fetch("/api/admin/logs");
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = (await response.json()) as { message: string };
      setMessage(body.message);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div>
      <AdminHeader title="Error logs" />
      {failed ? (
        <LoadFailed
          message="We could not load the system logs."
          onRetry={() => void load()}
        />
      ) : message ? (
        <Notice>{message}</Notice>
      ) : (
        <LoadingNotice label="Loading logs…" />
      )}
    </div>
  );
}
