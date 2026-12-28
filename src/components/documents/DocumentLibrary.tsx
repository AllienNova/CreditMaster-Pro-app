"use client";

import { useState, useEffect, useCallback } from "react";
import { Document, DocumentType } from "@/lib/documents/document-service";
import DocumentCard from "./DocumentCard";
import DocumentUpload from "./DocumentUpload";
import { openDocument } from "./open-document";
import { EmptyState } from "@/components/ui/EmptyState";
import { useAuth } from "@/hooks/useAuth";

type ViewMode = "grid" | "list";
type SortBy = "date" | "name" | "size";

export default function DocumentLibrary() {
  const { user, loading: authLoading } = useAuth();
  const [documents, setDocuments] = useState<Document[]>([]);
  const [filteredDocuments, setFilteredDocuments] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters and view
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [searchTerm, setSearchTerm] = useState("");
  const [typeFilter, setTypeFilter] = useState<DocumentType | "all">("all");
  const [sortBy, setSortBy] = useState<SortBy>("date");
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const fetchDocuments = useCallback(async () => {
    if (!user) return;

    setLoading(true);
    setError(null);

    try {
      const response = await fetch(`/api/documents`);

      if (!response.ok) {
        throw new Error("Failed to fetch documents");
      }

      const data = await response.json();
      setDocuments(data.documents || []);
    } catch {
      setError("Your documents are still saved. Try again in a moment.");
    } finally {
      setLoading(false);
    }
  }, [user]);

  const filterAndSortDocuments = useCallback(() => {
    let filtered = [...documents];

    // Apply search filter
    if (searchTerm) {
      filtered = filtered.filter(
        (doc) =>
          doc.originalName.toLowerCase().includes(searchTerm.toLowerCase()) ||
          doc.type.toLowerCase().includes(searchTerm.toLowerCase()),
      );
    }

    // Apply type filter
    if (typeFilter !== "all") {
      filtered = filtered.filter((doc) => doc.type === typeFilter);
    }

    // Apply sorting
    filtered.sort((a, b) => {
      switch (sortBy) {
        case "date":
          // Dates arrive as JSON strings, whatever the type says.
          return (
            new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime()
          );
        case "name":
          return a.originalName.localeCompare(b.originalName);
        case "size":
          return b.size - a.size;
        default:
          return 0;
      }
    });

    setFilteredDocuments(filtered);
  }, [documents, searchTerm, typeFilter, sortBy]);

  useEffect(() => {
    if (authLoading) return;
    if (user) void fetchDocuments();
    else setLoading(false);
  }, [authLoading, user, fetchDocuments]);

  useEffect(() => {
    filterAndSortDocuments();
  }, [filterAndSortDocuments]);

  const handleUploadSuccess = (document: Document) => {
    setDocuments((prev) => [document, ...prev]);
    setShowUploadModal(false);
  };

  const handleDelete = async (documentId: string) => {
    if (!confirm("Are you sure you want to delete this document?")) {
      return;
    }

    setActionError(null);
    try {
      const response = await fetch(`/api/documents?documentId=${documentId}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        throw new Error("Failed to delete document");
      }

      setDocuments((prev) => prev.filter((doc) => doc.id !== documentId));
    } catch {
      setActionError("We could not delete that document. It is still here.");
    }
  };

  const handleDownload = async (document: Document) => {
    setActionError(null);
    if (!(await openDocument(document.id))) {
      setActionError(
        "We could not open that document. Check that your browser allows pop-ups, then try again.",
      );
    }
  };

  const documentTypes: { value: DocumentType | "all"; label: string }[] = [
    { value: "all", label: "All Documents" },
    { value: "credit_report", label: "Credit Reports" },
    { value: "dispute_letter", label: "Dispute Letters" },
    { value: "evidence", label: "Evidence" },
    { value: "identity_document", label: "ID Documents" },
    { value: "proof_of_address", label: "Proof of Address" },
    { value: "income_verification", label: "Income Verification" },
    { value: "other", label: "Other" },
  ];

  if (loading) {
    return (
      <div
        role="status"
        aria-label="Loading documents"
        className="bg-white dark:bg-slate-800 rounded-lg shadow p-6 animate-pulse"
      >
        <div className="h-10 bg-gray-200 dark:bg-slate-700 rounded mb-6"></div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="h-48 bg-gray-200 dark:bg-slate-700 rounded"
            ></div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white dark:bg-slate-800 rounded-lg shadow p-6">
        <div role="alert" className="text-center py-12">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
            We could not load your documents
          </h2>
          <p className="text-gray-600 dark:text-slate-300 mb-4">{error}</p>
          <button
            type="button"
            onClick={fetchDocuments}
            className="px-6 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors"
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="bg-white dark:bg-slate-800 rounded-lg shadow">
        {/* Toolbar */}
        <div className="p-6 border-b border-gray-200 dark:border-slate-700">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            {/* Search */}
            <div className="flex-1 max-w-md">
              <input
                type="text"
                aria-label="Search documents"
                placeholder="Search documents..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full px-4 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-emerald-600 focus:border-transparent"
              />
            </div>

            {/* Filters and Actions */}
            <div className="flex flex-wrap items-center gap-3">
              {/* Type Filter */}
              <select
                aria-label="Filter by type"
                value={typeFilter}
                onChange={(e) =>
                  setTypeFilter(e.target.value as DocumentType | "all")
                }
                className="px-4 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-emerald-600 focus:border-transparent"
              >
                {documentTypes.map((type) => (
                  <option key={type.value} value={type.value}>
                    {type.label}
                  </option>
                ))}
              </select>

              {/* Sort */}
              <select
                aria-label="Sort documents"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortBy)}
                className="px-4 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-emerald-600 focus:border-transparent"
              >
                <option value="date">Sort by Date</option>
                <option value="name">Sort by Name</option>
                <option value="size">Sort by Size</option>
              </select>

              {/* View Mode Toggle */}
              <div className="flex border border-gray-300 dark:border-slate-600 rounded-lg overflow-hidden">
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  className={`px-3 py-2 ${viewMode === "grid" ? "bg-emerald-600 text-white" : "bg-white text-gray-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-slate-700 dark:bg-slate-900"}`}
                  aria-label="Grid view"
                  aria-pressed={viewMode === "grid"}
                  title="Grid view"
                >
                  <svg
                    aria-hidden="true"
                    className="h-5 w-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    viewBox="0 0 24 24"
                  >
                    <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" />
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("list")}
                  className={`px-3 py-2 ${viewMode === "list" ? "bg-emerald-600 text-white" : "bg-white text-gray-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-slate-700 dark:bg-slate-900"}`}
                  aria-label="List view"
                  aria-pressed={viewMode === "list"}
                  title="List view"
                >
                  <svg
                    aria-hidden="true"
                    className="h-5 w-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    viewBox="0 0 24 24"
                  >
                    <path d="M4 6h16M4 12h16M4 18h16" />
                  </svg>
                </button>
              </div>

              {/* Upload Button */}
              <button
                type="button"
                onClick={() => setShowUploadModal(true)}
                className="px-6 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors font-semibold"
              >
                Upload
              </button>
            </div>
          </div>
        </div>

        {/* Documents */}
        <div className="p-6">
          {actionError && (
            <p
              role="alert"
              className="mb-4 text-sm text-gray-900 dark:text-white"
            >
              {actionError}
            </p>
          )}
          {filteredDocuments.length === 0 ? (
            <div>
              {searchTerm || typeFilter !== "all" ? (
                <EmptyState
                  type="search-empty"
                  title="No documents found"
                  description="Try adjusting your search or filter criteria"
                />
              ) : (
                <EmptyState
                  type="no-data"
                  title="No documents yet"
                  description="Upload your first document to get started"
                  primaryAction={{
                    label: "Upload Document",
                    onClick: () => setShowUploadModal(true),
                  }}
                />
              )}
            </div>
          ) : (
            <div
              className={
                viewMode === "grid"
                  ? "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
                  : "space-y-4"
              }
            >
              {filteredDocuments.map((document) => (
                <DocumentCard
                  key={document.id}
                  document={document}
                  viewMode={viewMode}
                  onDelete={handleDelete}
                  onDownload={handleDownload}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Upload Modal */}
      {showUploadModal && (
        <DocumentUpload
          onClose={() => setShowUploadModal(false)}
          onSuccess={handleUploadSuccess}
        />
      )}
    </>
  );
}
