/**
 * Multimodal Morning Stock & Instrument Advisor Agent API
 *
 * POST /api/ai/gemini/morning-brief
 * Combines multimodal intake (CSV, 10-Q PDFs, .pptx/.xlsx, chart PNGs, agentic videos),
 * `code_execution` quant verification, separate `google_search` + `url_context` catalysts,
 * and `gemini-decision-1` calibrated volatility triage.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withAuth } from "@/lib/auth/api-guard";
import { geminiNotAvailable, withGemini } from "@/lib/ai/gemini-access";
import { TOTAL_UPLOAD_MESSAGE, uploadedFile, withinTotalUploadLimit } from "@/lib/ai/upload-limit";
import {
	generateMorningInstrumentBrief,
	MAX_MEDIA_BYTES,
} from "@/lib/ai/gemini-multimodal-service";

const morningBriefSchema = z.object({
	tickers: z
		.array(z.string().trim().min(1).max(15))
		.min(1, "Provide at least one ticker")
		.max(10),
	focusPrompt: z.string().trim().max(1000).optional(),
	escalateToCarbon: z.boolean().optional(),
	catalystUrls: z
		.array(
			z
				.string()
				.trim()
				.url()
				.refine((u) => u.startsWith("https://"), "Catalyst URLs must use HTTPS"),
		)
		.max(3)
		.optional(),
	attachments: z
		.array(
			z.object({
				kind: z.enum(["csv", "document", "image", "video"]),
				mimeType: z.string().trim().min(3).max(120),
				base64Data: uploadedFile(MAX_MEDIA_BYTES),
				fileName: z.string().trim().max(180).optional(),
			}),
		)
		.max(5)
		.refine(withinTotalUploadLimit, TOTAL_UPLOAD_MESSAGE)
		.optional(),
});

export const POST = withAuth(withGemini({ failureMessage: "The brief could not be prepared. Please try again." }, async (request: NextRequest, _user, available) => {
	const rawBody = await request.json().catch(() => null);
	const parsed = morningBriefSchema.safeParse(rawBody);
	if (!parsed.success) {
		return NextResponse.json(
			{
				success: false,
				error: "Invalid morning brief request",
				details: parsed.error.issues.map((i) => i.message),
			},
			{ status: 400 },
		);
	}

	if (parsed.data.attachments?.length && !available.documents) return geminiNotAvailable();

	const result = await generateMorningInstrumentBrief(parsed.data);

	return NextResponse.json({
		success: true,
		data: result,
	});
}));
