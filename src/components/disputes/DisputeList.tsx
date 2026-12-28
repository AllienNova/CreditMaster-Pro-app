"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Dispute, DisputeStatus, Bureau } from "@/lib/disputes/dispute-service";
import ItemsToCheck from "./ItemsToCheck";
import { BUREAU_NAMES } from "./bureau-names";
import { EmptyState } from "@/components/ui/EmptyState";
import {
  ErrorPanel,
  LoadingPanel,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from "@/components/credit/ScreenParts";
import { useAuth } from "@/hooks/useAuth";

const CONTROL_CLASS =
  "min-h-11 rounded-lg border border-gray-300 bg-white px-4 py-2 text-gray-900 dark:border-slate-600 dark:bg-slate-800 dark:text-white";

export default function DisputeList() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<DisputeStatus | "all">(
    "all",
  );
  const [bureauFilter, setBureauFilter] = useState<Bureau | "all">("all");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Fetch disputes
  const fetchDisputes = useCallback(async () => {
    if (!user) return;

    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams();

      if (statusFilter !== "all") {
        params.append("status", statusFilter);
      }

      const response = await fetch(`/api/disputes?${params}`);

      if (!response.ok) {
        throw new Error("Your disputes could not be loaded.");
      }

      // `/api/disputes` answers `{ success, data: { items, total, page, … } }`.
      // This read `.disputes`, a key it has never returned, so the list was
      // unconditionally empty — and "no disputes yet" is a plausible enough
      // screen that nothing looked broken.
      const body = (await response.json()) as {
        data?: { items?: Dispute[] };
      } | null;
      setDisputes(body?.data?.items ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "An error occurred");
    } finally {
      setLoading(false);
    }
  }, [user, statusFilter]);

  useEffect(() => {
    if (!authLoading && user) {
      void fetchDisputes();
    }
  }, [authLoading, user, fetchDisputes]);

  // Filter disputes
  const filteredDisputes = disputes.filter((dispute) => {
    const matchesSearch =
      dispute.itemDescription
        .toLowerCase()
        .includes(searchTerm.toLowerCase()) ||
      dispute.reason.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesBureau =
      bureauFilter === "all" || dispute.bureau === bureauFilter;

    return matchesSearch && matchesBureau;
  });

  // Paginate disputes
  const totalPages = Math.ceil(filteredDisputes.length / itemsPerPage);
  const paginatedDisputes = filteredDisputes.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage,
  );

  if (authLoading) {
    return <LoadingPanel label="Loading your disputes" />;
  }

  if (!user) {
    return (
      <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 text-yellow-700">
        Please log in to view your disputes.
      </div>
    );
  }

  if (loading) {
    return <LoadingPanel label="Loading your disputes" />;
  }

  if (error) {
    return (
      <ErrorPanel message={error} onRetry={() => void fetchDisputes()} />
    );
  }

  return (
    <>
      <ItemsToCheck />

      <div className="mt-6 rounded-xl border border-gray-200 bg-white dark:border-slate-700 dark:bg-slate-800">
        {/* Filters and Search */}
        <div className="p-6 border-b border-gray-200 dark:border-slate-700">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            {/* Search */}
            <div className="flex-1 max-w-md">
              <input
                type="search"
                aria-label="Search disputes"
                placeholder="Search disputes"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className={`w-full ${CONTROL_CLASS}`}
              />
            </div>

            {/* Filters */}
            <div className="flex flex-wrap gap-3">
              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as DisputeStatus | "all")
                }
                className={CONTROL_CLASS}
              >
                <option value="all">All statuses</option>
                <option value="draft">Draft</option>
                <option value="sent">Sent</option>
                <option value="under_review">Under review</option>
                <option value="resolved">Resolved</option>
                <option value="rejected">Rejected</option>
                <option value="escalated">Escalated</option>
              </select>

              <select
                aria-label="Filter by bureau"
                value={bureauFilter}
                onChange={(e) =>
                  setBureauFilter(e.target.value as Bureau | "all")
                }
                className={CONTROL_CLASS}
              >
                <option value="all">All bureaus</option>
                <option value="experian">Experian</option>
                <option value="equifax">Equifax</option>
                <option value="transunion">TransUnion</option>
              </select>

              <Link
                href="/disputes/new"
                className={PRIMARY_BUTTON_CLASS}
              >
                New dispute
              </Link>
            </div>
          </div>
        </div>

        {/* Disputes List */}
        {paginatedDisputes.length === 0 ? (
          <div>
            {searchTerm || statusFilter !== "all" || bureauFilter !== "all" ? (
              <EmptyState
                headingLevel="h3"
                type="search-empty"
                title="No disputes match your filters"
                description="Try adjusting your search or filter criteria"
              />
            ) : (
              <EmptyState
                headingLevel="h3"
                type="no-data"
                title="No disputes yet"
                description="If something on a credit report is wrong, you can ask the bureau to correct it."
                primaryAction={{
                  label: "New dispute",
                  onClick: () => router.push("/disputes/new"),
                }}
              />
            )}
          </div>
        ) : (
          <>
            <div className="divide-y divide-gray-200 dark:divide-slate-700">
              {paginatedDisputes.map((dispute) => (
                <DisputeCard key={dispute.id} dispute={dispute} />
              ))}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="p-6 border-t border-gray-200 dark:border-slate-700 flex items-center justify-between">
                <div className="text-sm text-gray-600 dark:text-slate-300">
                  Showing {(currentPage - 1) * itemsPerPage + 1} to{" "}
                  {Math.min(
                    currentPage * itemsPerPage,
                    filteredDisputes.length,
                  )}{" "}
                  of {filteredDisputes.length} disputes
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                    className={`${SECONDARY_BUTTON_CLASS} disabled:cursor-not-allowed disabled:opacity-50`}
                  >
                    Previous
                  </button>
                  <button
                    onClick={() =>
                      setCurrentPage((p) => Math.min(totalPages, p + 1))
                    }
                    disabled={currentPage === totalPages}
                    className={`${SECONDARY_BUTTON_CLASS} disabled:cursor-not-allowed disabled:opacity-50`}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}

const STATUS_LABELS: Record<DisputeStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  under_review: "Under review",
  resolved: "Resolved",
  rejected: "Rejected",
  escalated: "Escalated",
};

function DisputeCard({ dispute }: { dispute: Dispute }) {
  const statusColors = {
    draft: "bg-gray-100 dark:bg-slate-800 text-gray-800 dark:text-slate-100",
    sent: "bg-blue-100 text-blue-800",
    under_review: "bg-yellow-100 text-yellow-800",
    resolved: "bg-green-100 text-green-800",
    rejected: "bg-red-100 text-red-800",
    escalated: "bg-blue-100 text-blue-800",
  };

  const formatDate = (date: Date) => {
    return new Date(date).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  return (
    <Link
      href={`/disputes/${dispute.id}`}
      className="block p-6 hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors"
    >
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <div className="flex items-center gap-3 mb-2">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
              {dispute.itemType}
            </h3>
            <span
              className={`px-3 py-1 rounded-full text-xs font-medium ${statusColors[dispute.status]}`}
            >
              {STATUS_LABELS[dispute.status]}
            </span>
          </div>
          <p className="text-gray-600 dark:text-slate-300 mb-2">
            {dispute.itemDescription}
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-600 dark:text-slate-300">
            <span className="font-medium">{BUREAU_NAMES[dispute.bureau]}</span>
            <span>Created: {formatDate(dispute.createdAt)}</span>
            {dispute.sentAt && <span>Sent: {formatDate(dispute.sentAt)}</span>}
            {dispute.estimatedResolutionDate && (
              <span>
                Expected by: {formatDate(dispute.estimatedResolutionDate)}
              </span>
            )}
          </div>
        </div>
        <div className="ml-4">
          <svg
            aria-hidden="true"
            className="w-6 h-6 text-gray-400 dark:text-slate-500"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M9 5l7 7-7 7"
            />
          </svg>
        </div>
      </div>
    </Link>
  );
}
