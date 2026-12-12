/**
 * Tax Document Upload API Route
 *
 * POST /api/tax/documents/upload
 * Uploads and processes a tax document using multi-provider OCR.
 *
 * SECURITY:
 * - Requires authentication
 * - File size limit: 10MB
 * - Supported formats: PDF, PNG, JPG, JPEG
 * - All processing logged for audit
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth, type AuthedUser } from "@/lib/auth/api-guard";
import { createClient } from "@/lib/supabase/server";
import { isFlagEnabledFailClosed } from "@/lib/flags";

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const ALLOWED_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/jpg",
];

export const POST = withAuth(async (request: NextRequest, user: AuthedUser) => {
  // R-AG-00 (G-036): tax documents carry SSNs and the extractors send the image
  // to a vision vendor. Off, or unreadable, means the feature does not exist:
  // the file is not read and the processor module (which builds vendor clients
  // on import) is never loaded.
  if (!(await isFlagEnabledFailClosed("tax_doc_extraction"))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const supabase = await createClient();

    // 2. Parse form data
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const taxYear = formData.get("taxYear") as string | null;

    if (!file) {
      return NextResponse.json(
        {
          error: "No file provided",
          message: "Please select a file to upload.",
        },
        { status: 400 },
      );
    }

    // 3. Validate file size
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        {
          error: "File too large",
          message: "File size must be less than 10MB.",
        },
        { status: 400 },
      );
    }

    // 4. Validate file type
    if (!ALLOWED_TYPES.includes(file.type)) {
      return NextResponse.json(
        {
          error: "Invalid file type",
          message: "Supported formats: PDF, PNG, JPG, JPEG.",
        },
        { status: 400 },
      );
    }

    // 5. Convert file to base64
    const arrayBuffer = await file.arrayBuffer();
    const base64Image = Buffer.from(arrayBuffer).toString("base64");

    // 6. Process document with multi-provider OCR
    const { taxDocumentProcessor } = await import("@/lib/tax/documents");
    const result = await taxDocumentProcessor.processDocument(user.id, {
      base64Image,
      mimeType: file.type,
      fileName: file.name,
      fileSize: file.size,
    });

    // 7. Store document metadata in database
    const insertData = {
      user_id: user.id,
      tax_year:
        result.taxYear || parseInt(taxYear || String(new Date().getFullYear())),
      document_type: result.documentType as string,
      document_name: file.name,
      file_size: file.size,
      mime_type: file.type,
      extracted_data: result.extractedData as unknown as Record<
        string,
        unknown
      >,
      extraction_confidence: result.overallConfidence,
      is_verified: !result.requiresReview,
    };
    const { data: docRecord, error: dbError } = await supabase
      .from("tax_documents")
      .insert(insertData as never)
      .select()
      .single();

    if (dbError) {
      // An EMPTY block sat here and the handler then returned success: true
      // with databaseRecordId undefined. The extraction had run, the user was
      // told their W-2 was saved, and no row existed — so the document was
      // absent from their list on the next load with no error anywhere and no
      // way to tell it apart from having never uploaded it.
      //
      // The upload is not partially successful: without the row there is
      // nothing to verify, correct or calculate from.
      console.error("Failed to persist tax document record:", dbError);
      return NextResponse.json(
        {
          success: false,
          error: "Storage error",
          message:
            "The document was processed but could not be saved. Please try uploading it again.",
        },
        { status: 500 },
      );
    }

    // 8. Return result
    return NextResponse.json({
      success: true,
      data: {
        documentId: result.documentId,
        documentType: result.documentType,
        documentTypeConfidence: result.documentTypeConfidence,
        taxYear: result.taxYear,
        extractedData: result.extractedData,
        overallConfidence: result.overallConfidence,
        providersUsed: result.providersUsed,
        requiresReview: result.requiresReview,
        reviewReasons: result.reviewReasons,
        validationErrors: result.validationErrors,
        isValid: result.isValid,
        processingTimeMs: result.totalProcessingTimeMs,
      },
      metadata: {
        fileName: file.name,
        fileSize: file.size,
        processedAt: result.processedAt.toISOString(),
        databaseRecordId: (docRecord as Record<string, unknown> | null)?.id,
      },
    });
  } catch (_error) {
    // Error silently caught
    return NextResponse.json(
      {
        error: "Processing failed",
        message:
          "Unable to process the document. Please try again or upload a different file.",
      },
      { status: 500 },
    );
  }
});

export const config = {
  api: {
    bodyParser: false,
  },
};
