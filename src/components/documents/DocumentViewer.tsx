"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Document, DocumentType } from "@/lib/documents/document-service";
import { useAuth } from "@/hooks/useAuth";
import { Icon } from "@/components/ui/Icon";
import Dialog from "./Dialog";
import { openDocument } from "./open-document";

interface DocumentViewerProps {
  documentId: string;
}

export default function DocumentViewer({ documentId }: DocumentViewerProps) {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [document, setDocument] = useState<Document | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showTagsModal, setShowTagsModal] = useState(false);
  const [newTags, setNewTags] = useState("");
  const [tagError, setTagError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  /**
   * A short-lived URL, minted for this view.
   *
   * `document.url` is the SEVEN-DAY presigned link cached in `s3_url`. Putting
   * that in the DOM leaves a week-long bearer credential to someone's tax
   * return in the page source, the browser history and any referrer. The
   * download route already mints a five-minute one; the preview uses that.
   */
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const fetchDocument = useCallback(async () => {
    if (!user) return;

    setLoading(true);
    setError(null);

    try {
      const response = await fetch(`/api/documents?documentId=${documentId}`);

      if (!response.ok) {
        throw new Error("Document not found");
      }

      const data = await response.json();
      setDocument(data.document);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load document");
    } finally {
      setLoading(false);
    }
  }, [user, documentId]);

  useEffect(() => {
    if (authLoading) return;
    if (user) void fetchDocument();
    else setLoading(false);
  }, [documentId, authLoading, user, fetchDocument]);

  useEffect(() => {
    if (!document) return;
    let cancelled = false;

    void (async () => {
      try {
        const response = await fetch(`/api/documents/${documentId}/download`);
        if (!response.ok) return;
        const link = (await response.json()) as { url?: string };
        if (!cancelled && typeof link.url === "string") setPreviewUrl(link.url);
      } catch {
        // The preview pane falls back to "cannot preview"; the document
        // metadata already rendered and is not affected.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [document, documentId]);

  const handleDownload = async () => {
    setActionError(null);
    if (!(await openDocument(documentId))) {
      setActionError(
        "We could not open this document. Check that your browser allows pop-ups, then try again.",
      );
    }
  };

  const handleDelete = async () => {
    if (!confirm("Are you sure you want to delete this document?")) {
      return;
    }

    try {
      const response = await fetch(`/api/documents?documentId=${documentId}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        throw new Error("Failed to delete document");
      }

      router.push("/documents");
    } catch {
      setActionError("We could not delete this document. It is still here.");
    }
  };

  const handleAddTags = async () => {
    if (!newTags.trim() || !document) return;
    setTagError(null);

    try {
      const tags = newTags
        .split(",")
        .map((tag) => tag.trim())
        .filter((tag) => tag);

      const response = await fetch("/api/documents", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentId,
          action: "add_tags",
          tags,
        }),
      });

      if (!response.ok) {
        throw new Error("Failed to add tags");
      }

      const data = await response.json();
      setDocument(data.document);
      setNewTags("");
      setShowTagsModal(false);
    } catch {
      setTagError("We could not add those tags. Try again.");
    }
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return "0 Bytes";
    const k = 1024;
    const sizes = ["Bytes", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + " " + sizes[i];
  };

  const formatDate = (date: Date): string => {
    return new Date(date).toLocaleString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const formatTypeName = (type: DocumentType): string => {
    return type
      .split("_")
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ");
  };

  const isPDF = (mimeType: string): boolean => {
    return mimeType === "application/pdf";
  };

  const isImage = (mimeType: string): boolean => {
    return mimeType.startsWith("image/");
  };

  if (loading) {
    return (
      <div
        role="status"
        aria-label="Loading document"
        className="animate-pulse"
      >
        <div className="h-8 bg-gray-200 dark:bg-slate-700 rounded w-1/4 mb-6"></div>
        <div className="bg-white dark:bg-slate-800 rounded-lg shadow p-6">
          <div className="h-96 bg-gray-200 dark:bg-slate-700 rounded"></div>
        </div>
      </div>
    );
  }

  if (error || !document) {
    return (
      <div className="bg-white dark:bg-slate-800 rounded-lg shadow p-6">
        <div role="alert" className="text-center py-12">
          <h1 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
            We could not open this document
          </h1>
          <p className="text-gray-600 dark:text-slate-300 mb-4">
            {error || "Document not found"}
          </p>
          <button
            type="button"
            onClick={() => router.push("/documents")}
            className="px-6 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors"
          >
            Back to Documents
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* Header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => router.push("/documents")}
            className="text-gray-600 hover:text-gray-900 dark:text-white dark:hover:text-white"
          >
            ← Back to documents
          </button>
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
              {document.originalName}
            </h1>
            <p className="text-sm text-gray-600 dark:text-slate-300 mt-1">
              {formatTypeName(document.type)} · {formatFileSize(document.size)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap justify-end">
          <button
            type="button"
            onClick={handleDownload}
            className="px-4 py-2 border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-200 rounded-lg hover:bg-gray-50 dark:hover:bg-slate-700 dark:bg-slate-900 transition-colors"
          >
            Download
          </button>
          <button
            type="button"
            onClick={() => setShowTagsModal(true)}
            className="px-4 py-2 border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-200 rounded-lg hover:bg-gray-50 dark:hover:bg-slate-700 dark:bg-slate-900 transition-colors"
          >
            Add tags
          </button>
          <button
            type="button"
            onClick={handleDelete}
            className="px-4 py-2 border border-red-300 text-red-600 rounded-lg hover:bg-red-50 transition-colors"
          >
            Delete
          </button>
        </div>
      </div>

      {actionError && (
        <p role="alert" className="mb-6 text-sm text-gray-900 dark:text-white">
          {actionError}
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Preview */}
        <div className="lg:col-span-2">
          <div className="bg-white dark:bg-slate-800 rounded-lg shadow overflow-hidden">
            <div className="p-4 bg-gray-50 dark:bg-slate-900 border-b border-gray-200 dark:border-slate-700">
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
                Preview
              </h2>
            </div>
            <div className="p-6">
              {isPDF(document.mimeType) && previewUrl ? (
                <iframe
                  src={previewUrl}
                  className="w-full h-[600px] border border-gray-300 dark:border-slate-600 rounded"
                  title={document.originalName}
                />
              ) : isImage(document.mimeType) && previewUrl ? (
                <img
                  src={previewUrl}
                  alt={document.originalName}
                  className="w-full h-auto rounded border border-gray-300 dark:border-slate-600"
                />
              ) : (
                <div className="text-center py-12">
                  <Icon
                    name="document-text"
                    className="mx-auto mb-4 h-12 w-12 text-gray-500 dark:text-slate-400"
                  />
                  <p className="text-gray-600 dark:text-slate-300 mb-4">
                    We cannot show a preview of this file
                  </p>
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="px-6 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors"
                  >
                    Download to View
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Metadata */}
        <div className="space-y-6">
          {/* Document Info */}
          <div className="bg-white dark:bg-slate-800 rounded-lg shadow p-6">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
              Document Information
            </h2>
            <dl className="space-y-3">
              <div>
                <dt className="text-sm font-medium text-gray-600 dark:text-slate-300">
                  Type
                </dt>
                <dd className="text-sm text-gray-900 dark:text-white mt-1">
                  {formatTypeName(document.type)}
                </dd>
              </div>
              <div>
                <dt className="text-sm font-medium text-gray-600 dark:text-slate-300">
                  File Name
                </dt>
                <dd className="text-sm text-gray-900 dark:text-white mt-1 break-all">
                  {document.originalName}
                </dd>
              </div>
              <div>
                <dt className="text-sm font-medium text-gray-600 dark:text-slate-300">
                  Size
                </dt>
                <dd className="text-sm text-gray-900 dark:text-white mt-1">
                  {formatFileSize(document.size)}
                </dd>
              </div>
              <div>
                <dt className="text-sm font-medium text-gray-600 dark:text-slate-300">
                  Format
                </dt>
                <dd className="text-sm text-gray-900 dark:text-white mt-1">
                  {document.mimeType}
                </dd>
              </div>
              <div>
                <dt className="text-sm font-medium text-gray-600 dark:text-slate-300">
                  Uploaded
                </dt>
                <dd className="text-sm text-gray-900 dark:text-white mt-1">
                  {formatDate(document.uploadedAt)}
                </dd>
              </div>
            </dl>
          </div>

          {/* Tags */}
          <div className="bg-white dark:bg-slate-800 rounded-lg shadow p-6">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
              Tags
            </h2>
            {document.tags && document.tags.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {document.tags.map((tag, index) => (
                  <span
                    key={index}
                    className="px-3 py-1 bg-blue-100 text-blue-700 rounded-full text-sm"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-sm text-gray-600 dark:text-slate-300">
                No tags yet
              </p>
            )}
          </div>
        </div>
      </div>

      {showTagsModal && (
        <Dialog title="Add Tags" onClose={() => setShowTagsModal(false)}>
          <div className="px-6 py-6">
            <label
              htmlFor="new-tags"
              className="block text-sm font-medium text-gray-700 dark:text-slate-200 mb-2"
            >
              Tags (comma-separated)
            </label>
            <input
              id="new-tags"
              type="text"
              value={newTags}
              onChange={(e) => setNewTags(e.target.value)}
              placeholder="e.g., important, 2024, experian"
              className="w-full px-4 py-2 border border-gray-300 dark:border-slate-600 rounded-lg focus:ring-2 focus:ring-emerald-600 focus:border-transparent"
            />
            {tagError && (
              <p
                role="alert"
                className="mt-2 text-sm text-gray-900 dark:text-white"
              >
                {tagError}
              </p>
            )}
          </div>
          <div className="px-6 py-4 bg-gray-50 dark:bg-slate-900 border-t border-gray-200 dark:border-slate-700 flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowTagsModal(false)}
              className="px-6 py-2 border border-gray-300 dark:border-slate-600 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-700 dark:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleAddTags}
              className="px-6 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors"
            >
              Add Tags
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
