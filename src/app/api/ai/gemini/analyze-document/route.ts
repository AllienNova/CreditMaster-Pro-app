/**
 * Multimodal Financial Document Analysis + Calibrated Triage API
 *
 * POST /api/ai/gemini/analyze-document
 * Uses `gemini-4-hydrogen` (Interactions API) for structured extraction and
 * `gemini-decision-1` (Decisions API, v1beta) for calibrated action routing.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withAuth } from "@/lib/auth/api-guard";
import { withGemini } from "@/lib/ai/gemini-access";
import {
	analyzeFinancialDocument,
	MAX_DOCUMENT_BYTES,
	SUPPORTED_DOCUMENT_MIME_TYPES,
} from "@/lib/ai/gemini-intelligence-service";

const analyzeDocumentSchema = z.object({
	mimeType: z.enum(SUPPORTED_DOCUMENT_MIME_TYPES),
	base64Data: z
		.string()
		.min(1, "Document payload is required")
		.max(Math.ceil(MAX_DOCUMENT_BYTES * 1.45), "Document exceeds 10 MB limit"),
	fileName: z.string().trim().max(180).optional(),
	userGoal: z.string().trim().max(300).optional(),
});

export const POST = withAuth(withGemini({ need: "documents", failureMessage: "The document could not be analyzed. Please try again." }, async (request: NextRequest) => {
	const rawBody = await request.json().catch(() => null);
	const parsed = analyzeDocumentSchema.safeParse(rawBody);
	if (!parsed.success) {
		return NextResponse.json(
			{
				success: false,
				error: "Invalid document analysis request",
				details: parsed.error.issues.map((i) => i.message),
			},
			{ status: 400 },
		);
	}

	const analysis = await analyzeFinancialDocument({
		mimeType: parsed.data.mimeType,
		base64Data: parsed.data.base64Data,
		fileName: parsed.data.fileName,
		userGoal: parsed.data.userGoal,
	});

	return NextResponse.json({
		success: true,
		data: analysis,
	});
}));
