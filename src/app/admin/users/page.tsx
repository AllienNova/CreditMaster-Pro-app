"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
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
  TEXT_LINK,
  formatUtcDate,
  words,
} from "@/components/admin/AdminUI";

interface UserRow {
  id: string;
  full_name: string | null;
  email: string | null;
  subscription_tier: string | null;
  subscription_status: string | null;
  created_at: string;
}

interface UsersPage {
  users: UserRow[];
  total: number;
  totalPages: number;
}

const PAGE_SIZE = 20;
const SEARCH_PAUSE_MS = 300;

/** The values the profiles table allows; anything else can never match. */
const PLANS = [
  ["all", "All plans"],
  ["free", "Free"],
  ["standard", "Standard"],
  ["pro", "Pro"],
  ["family-duo", "Family Duo"],
  ["family", "Family"],
  ["family-plus", "Family Plus"],
] as const;

const BILLING_STATES = [
  ["all", "All billing states"],
  ["active", "Active"],
  ["trialing", "Trialing"],
  ["past_due", "Past due"],
  ["unpaid", "Unpaid"],
  ["paused", "Paused"],
  ["canceled", "Canceled"],
] as const;

const billingTone = (status: string) =>
  status === "active" || status === "trialing" ? "good" : "warn";

export default function AdminUsersPage() {
  const [data, setData] = useState<UsersPage | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [page, setPage] = useState(1);
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [plan, setPlan] = useState("all");

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(typed.trim());
      setPage(1);
    }, SEARCH_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  useEffect(() => {
    // A slow answer to an earlier filter must not replace a newer one.
    let current = true;
    const load = async () => {
      setData(null);
      setFailed(false);
      const query = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_SIZE),
      });
      if (search) query.set("search", search);
      if (status !== "all") query.set("status", status);
      if (plan !== "all") query.set("plan", plan);
      try {
        const response = await fetch(`/api/admin/users?${query}`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const body = (await response.json()) as UsersPage;
        if (current) {
          setData({
            users: body.users,
            total: body.total,
            totalPages: body.totalPages,
          });
        }
      } catch {
        if (current) setFailed(true);
      }
    };
    void load();
    return () => {
      current = false;
    };
  }, [page, search, status, plan, attempt]);

  const choose = (set: (value: string) => void) => (value: string) => {
    set(value);
    setPage(1);
  };

  return (
    <div>
      <AdminHeader title="Users" />

      <div className="mb-6 grid gap-4 md:grid-cols-3">
        <InputField
          type="search"
          label="Name or email"
          value={typed}
          onChange={setTyped}
        />
        <SelectField
          label="Plan"
          value={plan}
          onChange={choose(setPlan)}
          options={PLANS}
        />
        <SelectField
          label="Billing"
          value={status}
          onChange={choose(setStatus)}
          options={BILLING_STATES}
        />
      </div>

      {failed ? (
        <LoadFailed
          message="We could not load the users."
          onRetry={() => setAttempt((n) => n + 1)}
        />
      ) : !data ? (
        <LoadingNotice label="Loading users…" />
      ) : data.users.length === 0 ? (
        <Notice>No users match.</Notice>
      ) : (
        <>
          <p className={`mb-2 text-sm ${MUTED}`}>
            {data.total.toLocaleString("en-US")}{" "}
            {data.total === 1 ? "user" : "users"}
          </p>
          <AdminTable
            label="Users"
            columns={["User", "Plan", "Billing", "Joined", "Details"]}
          >
            {data.users.map((user) => (
              <tr key={user.id}>
                <td className={CELL}>
                  <p className="font-medium">
                    {user.full_name || "No name on file"}
                  </p>
                  <p className={MUTED}>{user.email || "No email on file"}</p>
                </td>
                <td className={`${CELL} capitalize`}>
                  {words(user.subscription_tier || "None recorded")}
                </td>
                <td className={CELL}>
                  {user.subscription_status ? (
                    <Badge
                      value={user.subscription_status}
                      tone={billingTone(user.subscription_status)}
                    />
                  ) : (
                    <span className={MUTED}>No subscription</span>
                  )}
                </td>
                <td className={CELL}>{formatUtcDate(user.created_at)}</td>
                <td className={CELL}>
                  <Link
                    href={`/admin/users/${user.id}`}
                    aria-label={`View ${user.email || user.full_name || "user"}`}
                    className={TEXT_LINK}
                  >
                    View
                  </Link>
                </td>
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
