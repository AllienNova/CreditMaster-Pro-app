"use client";

import { useEffect, useState } from "react";
import {
  AdminHeader,
  AdminTable,
  Badge,
  CELL,
  InputField,
  LoadFailed,
  LoadingNotice,
  MUTED,
  Notice,
  Pager,
  SelectField,
  formatUtc,
  type Tone,
} from "@/components/admin/AdminUI";

/*
 * Every filter is applied by the server, so it searches the whole trail rather
 * than the rows that happen to be on screen. A row with no severity shows none:
 * "low" would be a claim about the event.
 */

interface AuditRow {
  id: string;
  action: string | null;
  ip_address: string | null;
  message: string | null;
  severity: string | null;
  created_at: string;
  profiles: { full_name: string | null; email: string | null } | null;
}

interface AuditPage {
  logs: AuditRow[];
  total: number;
  totalPages: number;
}

const PAGE_SIZE = 50;

const SEVERITIES = [
  ["all", "Any severity"],
  ["critical", "Critical"],
  ["high", "High"],
  ["medium", "Medium"],
  ["low", "Low"],
] as const;

const SEVERITY_TONES: Record<string, Tone> = {
  critical: "bad",
  high: "bad",
  medium: "warn",
};

export default function AdminAuditPage() {
  const [data, setData] = useState<AuditPage | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [page, setPage] = useState(1);
  const [action, setAction] = useState("all");
  const [seenActions, setSeenActions] = useState<string[]>([]);
  const [severity, setSeverity] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  useEffect(() => {
    let current = true;
    const load = async () => {
      setData(null);
      setFailed(false);
      const query = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_SIZE),
      });
      if (action !== "all") query.set("action", action);
      if (severity !== "all") query.set("severity", severity);
      if (from) query.set("startDate", `${from}T00:00:00.000Z`);
      if (to) query.set("endDate", `${to}T23:59:59.999Z`);
      try {
        const response = await fetch(`/api/admin/audit?${query}`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const body = (await response.json()) as AuditPage;
        if (!current) return;
        setData({
          logs: body.logs,
          total: body.total,
          totalPages: body.totalPages,
        });
        setSeenActions((seen) =>
          [
            ...new Set([...seen, ...body.logs.flatMap((l) => l.action ?? [])]),
          ].sort(),
        );
      } catch {
        if (current) setFailed(true);
      }
    };
    void load();
    return () => {
      current = false;
    };
  }, [page, action, severity, from, to, attempt]);

  const choose = (set: (value: string) => void) => (value: string) => {
    set(value);
    setPage(1);
  };
  const filtered =
    action !== "all" || severity !== "all" || from !== "" || to !== "";

  return (
    <div>
      <AdminHeader title="Audit trail" note="Dates and times are in UTC." />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SelectField
          label="Action"
          value={action}
          onChange={choose(setAction)}
          options={[
            ["all", "Any action"],
            ...seenActions.map((name) => [name, name] as const),
          ]}
        />
        <SelectField
          label="Severity"
          value={severity}
          onChange={choose(setSeverity)}
          options={SEVERITIES}
        />
        <InputField
          type="date"
          label="From"
          value={from}
          onChange={choose(setFrom)}
        />
        <InputField type="date" label="To" value={to} onChange={choose(setTo)} />
      </div>

      {failed ? (
        <LoadFailed
          message="We could not load the audit trail."
          onRetry={() => setAttempt((n) => n + 1)}
        />
      ) : !data ? (
        <LoadingNotice label="Loading the audit trail…" />
      ) : data.logs.length === 0 ? (
        <Notice>
          {filtered ? "No events match." : "No events have been recorded."}
        </Notice>
      ) : (
        <>
          <p className={`mb-2 text-sm ${MUTED}`}>
            {data.total.toLocaleString("en-US")}{" "}
            {data.total === 1 ? "event" : "events"}
          </p>
          <AdminTable
            label="Audit trail"
            columns={["When", "Action", "User", "Severity", "Details", "Address"]}
          >
            {data.logs.map((log) => (
              <tr key={log.id}>
                <td className={`${CELL} whitespace-nowrap`}>
                  {formatUtc(log.created_at)}
                </td>
                <td className={`${CELL} font-medium`}>
                  {log.action ?? "Not recorded"}
                </td>
                <td className={CELL}>
                  {log.profiles?.email ?? "No user recorded"}
                </td>
                <td className={CELL}>
                  {log.severity ? (
                    <Badge
                      value={log.severity}
                      tone={SEVERITY_TONES[log.severity] ?? "plain"}
                    />
                  ) : (
                    "–"
                  )}
                </td>
                <td className={`${CELL} max-w-xs break-words`}>
                  {log.message ?? "–"}
                </td>
                <td className={`${CELL} font-mono`}>{log.ip_address ?? "–"}</td>
              </tr>
            ))}
          </AdminTable>
          <Pager
            page={page}
            totalPages={data.totalPages}
            busy={false}
            onChange={setPage}
          />
        </>
      )}
    </div>
  );
}
