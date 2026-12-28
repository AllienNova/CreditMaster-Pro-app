import { NextRequest, NextResponse } from "next/server";
import { documentServiceDB } from "@/lib/documents/document-service-db";
import { withAuth, withPermission } from "@/lib/auth/api-guard";
import type { AuthedUser } from "@/lib/auth/api-guard";
import auditLogger from "@/lib/security/audit-logging";

export const GET = withAuth(async (request: NextRequest, user: AuthedUser) => {
  try {
    const { searchParams } = new URL(request.url);
    const documentId = searchParams.get("documentId");
    if (!documentId) {
      return NextResponse.json(
        { error: "documentId is required" },
        { status: 400 },
      );
    }

    // getDocument is user-scoped: returns null for wrong owner (IDOR safe — no existence leak).
    const document = await documentServiceDB.getDocument(documentId, user.id);
    if (!document) {
      return NextResponse.json(
        { error: "Document not found" },
        { status: 404 },
      );
    }

    // listShareLinks is user-scoped: only returns links owned by the authenticated user.
    const links = await documentServiceDB.listShareLinks(documentId, user.id);
    return NextResponse.json({ links });
  } catch (_error) {
    // DocumentShareRoute error: Failed to list share links
    void _error;
    return NextResponse.json(
      { error: "Failed to list share links" },
      { status: 500 },
    );
  }
});

// There is no page that opens a share link, so creating one would email
// recipients a link that does not work.
export const POST = withPermission("documents:share", async () =>
  NextResponse.json(
    {
      error:
        "Sharing documents by link is not available yet. No link was created and nobody was emailed.",
    },
    { status: 501 },
  ),
);

export const DELETE = withAuth(
  async (request: NextRequest, user: AuthedUser) => {
  try {
    const { searchParams } = new URL(request.url);
    const shareId = searchParams.get("shareId");
    if (!shareId) {
      return NextResponse.json(
        { error: "shareId is required" },
        { status: 400 },
      );
    }

    // revokeShareLink is user-scoped: returns false for wrong owner (IDOR safe).
    const revoked = await documentServiceDB.revokeShareLink(shareId, user.id);
    if (!revoked) {
      return NextResponse.json(
        { error: "Share link not found" },
        { status: 404 },
      );
    }

    await auditLogger.logAPIRequest(
      "DELETE",
      "/api/documents/share",
      user.id,
      200,
    );
    return NextResponse.json({ success: true });
  } catch (_error) {
    // DocumentShareRoute error: Failed to revoke share link
    void _error;
    return NextResponse.json(
      { error: "Failed to revoke share link" },
      { status: 500 },
    );
  }
});
