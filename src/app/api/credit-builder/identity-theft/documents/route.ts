import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { withAuth } from "@/lib/auth/api-guard";
import type { AuthedUser } from "@/lib/auth/api-guard";

/**
 * The caller's identity-theft paperwork.
 *
 * ADR-0013 D3: this is a FILTER over `public.documents`, not a second store.
 * That table already has the columns, the upload path and the S3 handling; a
 * parallel `identity_theft_documents` would have meant two of each to keep in
 * sync, and the one that drifted would be the one nobody was testing.
 *
 * The six types below were added to the `documents_type_check` vocabulary in
 * the same migration — without that, every identity-theft upload failed the
 * CHECK, which is what made a second table look necessary in the first place.
 */

const IDENTITY_THEFT_TYPES = [
  "police_report",
  "ftc_report",
  "affidavit",
  "dispute_letter",
  "correspondence",
  "evidence",
] as const;

interface DocumentRow {
  id: string;
  name: string;
  type: string;
  uploaded_at: string;
  s3_url: string | null;
}

export const GET = withAuth(async (_request: NextRequest, user: AuthedUser) => {
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
    );

    const { data, error } = await supabase
      .from("documents")
      .select("id, name, type, uploaded_at, s3_url")
      .eq("user_id", user.id)
      .in("type", [...IDENTITY_THEFT_TYPES])
      .order("uploaded_at", { ascending: false });

    if (error) {
      throw new Error(`Failed to load identity-theft documents: ${error.message}`);
    }

    return NextResponse.json({
      success: true,
      documents: ((data ?? []) as DocumentRow[]).map((row) => ({
        id: row.id,
        name: row.name,
        type: row.type,
        uploadDate: row.uploaded_at,
        url: row.s3_url ?? undefined,
      })),
    });
  } catch (error) {
    console.error("[identity-theft/documents] failed", error);
    return NextResponse.json(
      { success: false, error: "Failed to load identity-theft documents" },
      { status: 500 },
    );
  }
});
