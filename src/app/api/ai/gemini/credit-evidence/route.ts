/**
 * Dual-Resolution Credit Evidence Ingestion & Triage API
 *
 * POST /api/ai/gemini/credit-evidence
 * Uses `resolution: "low"` for multi-page bureau PDFs and `resolution: "high"`
 * for physical mail photos (envelope postmarks, FCRA § 611 dates), plus
 * `gemini-decision-1` triage and optional `gemini-embedding-2` vault indexing.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, type AuthedUser } from "@/lib/auth/api-guard";
import { withGemini } from "@/lib/ai/gemini-access";
import {
	MAX_DOCUMENT_BYTES,
	SUPPORTED_DOCUMENT_MIME_TYPES,
} from "@/lib/ai/gemini-intelligence-service";
import { analyzeCreditEvidence } from "@/lib/ai/gemini-multimodal-service";

const creditEvidenceSchema = z.object({
	sourceMode: z.enum(["bureau_pdf", "physical_mail_photo"]),
	mimeType: z.enum(SUPPORTED_DOCUMENT_MIME_TYPES),
	base64Data: z
		.string()
		.min(1, "Document payload is required")
		.max(Math.ceil(MAX_DOCUMENT_BYTES * 1.45), "Document exceeds 10 MB limit"),
	fileName: z.string().trim().max(180).optional(),
	userNote: z.string().trim().max(500).optional(),
	indexIntoVault: z.boolean().optional(),
});

export const POST = withAuth(withGemini({ need: "documents", failureMessage: "The document could not be analyzed. Please try again." }, async (request: NextRequest, user: AuthedUser, available) => {
	const rawBody = await request.json().catch(() => null);
	const parsed = creditEvidenceSchema.safeParse(rawBody);
	if (!parsed.success) {
		return NextResponse.json(
			{
				success: false,
				error: "Invalid credit evidence request",
				details: parsed.error.issues.map((i) => i.message),
			},
			{ status: 400 },
		);
	}

	const result = await analyzeCreditEvidence({
		userId: user.id,
		...parsed.data,
		indexIntoVault: available.vault && parsed.data.indexIntoVault,
	});

	return NextResponse.json({
		success: true,
		data: result,
	});
}));
