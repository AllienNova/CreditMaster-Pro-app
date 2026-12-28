"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AdminHeader,
  AdminTable,
  Badge,
  CELL,
  LoadFailed,
  LoadingNotice,
  Notice,
  SelectField,
  StatCard,
  TEXT_LINK,
  bureauName,
  formatUtcDate,
  words,
  type Tone,
} from "@/components/admin/AdminUI";

/*
 * No success rate or resolution time: no outcome history is recorded. Letters
 * and account numbers are not shown; the route does not send them.
 */

interface DisputeRow {
  id: string;
  user_id: string;
  user_email: string;
  bureau: string | null;
  status: string;
  item_type: string | null;
  created_at: string;
}

interface DisputeList {
  disputes: DisputeRow[];
  total: number;
}

/** The values the disputes table allows; anything else can never match. */
const STATUSES = [
  ["all", "All statuses"],
  ["draft", "Draft"],
  ["sent", "Sent"],
  ["under_review", "Under review"],
  ["resolved", "Resolved"],
  ["rejected", "Rejected"],
] as const;

const BUREAUS = [
  ["all", "All bureaus"],
  ["experian", "Experian"],
  ["equifax", "Equifax"],
  ["transunion", "TransUnion"],
] as const;

const STATUS_TONES: Record<string, Tone> = {
  sent: "info",
  under_review: "info",
  resolved: "good",
  rejected: "bad",
};

const AWAITING_REPLY = new Set(["sent", "under_review"]);

export default function AdminDisputesPage() {
  const [data, setData] = useState<DisputeList | null>(null);
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState("all");
  const [bureau, setBureau] = useState("all");

  const load = useCallback(async () => {
    setData(null);
    setFailed(false);
    try {
      const response = await fetch("/api/admin/disputes");
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = (await response.json()) as DisputeList;
      setData({ disputes: body.disputes, total: body.total });
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = data?.disputes ?? [];
  const shown = rows.filter(
    (d) =>
      (status === "all" || d.status === status) &&
      (bureau === "all" || d.bureau === bureau),
  );
  const awaiting = rows.filter((d) => AWAITING_REPLY.has(d.status)).length;

  return (
    <div>
      <AdminHeader title="Disputes" />

      {failed ? (
        <LoadFailed
          message="We could not load the disputes."
          onRetry={() => void load()}
        />
      ) : !data ? (
        <LoadingNotice label="Loading disputes…" />
      ) : rows.length === 0 ? (
        <Notice>No disputes have been created.</Notice>
      ) : (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-2">
            <StatCard
              label="All disputes"
              value={data.total.toLocaleString("en-US")}
              note={
                data.total > rows.length
                  ? `The newest ${rows.length.toLocaleString("en-US")} are listed`
                  : undefined
              }
            />
            <StatCard
              label="Awaiting a bureau reply"
              value={awaiting.toLocaleString("en-US")}
            />
          </div>

          <div className="mb-6 grid gap-4 sm:grid-cols-2">
            <SelectField
              label="Status"
              value={status}
              onChange={setStatus}
              options={STATUSES}
            />
            <SelectField
              label="Bureau"
              value={bureau}
              onChange={setBureau}
              options={BUREAUS}
            />
          </div>

          {shown.length === 0 ? (
            <Notice>No disputes match.</Notice>
          ) : (
            <AdminTable
              label="Disputes"
              columns={["User", "Item", "Bureau", "Status", "Created"]}
            >
              {shown.map((dispute) => (
                <tr key={dispute.id}>
                  <td className={CELL}>
                    <Link
                      href={`/admin/users/${dispute.user_id}`}
                      className={TEXT_LINK}
                    >
                      {dispute.user_email}
                    </Link>
                  </td>
                  <td className={`${CELL} capitalize`}>
                    {words(dispute.item_type || "Not recorded")}
                  </td>
                  <td className={CELL}>{bureauName(dispute.bureau)}</td>
                  <td className={CELL}>
                    <Badge
                      value={dispute.status}
                      tone={STATUS_TONES[dispute.status] ?? "plain"}
                    />
                  </td>
                  <td className={CELL}>{formatUtcDate(dispute.created_at)}</td>
                </tr>
              ))}
            </AdminTable>
          )}
        </>
      )}
    </div>
  );
}
