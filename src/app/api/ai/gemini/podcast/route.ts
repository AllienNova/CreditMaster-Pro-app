/**
 * AI Financial Podcast & Audio Briefing API
 *
 * POST /api/ai/gemini/podcast
 * Uses `gemini-4-hydrogen` for chart-aware 2-host scriptwriting and
 * `gemini-3.8-flash-tts` (`speech_metadata` annotations) for WAV audio synthesis.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withAuth } from "@/lib/auth/api-guard";
import { geminiNotAvailable, withGemini } from "@/lib/ai/gemini-access";
import { uploadedFile } from "@/lib/ai/upload-limit";
import {
	MAX_DOCUMENT_BYTES,
} from "@/lib/ai/gemini-intelligence-service";
import { generateFinancialPodcast } from "@/lib/ai/gemini-multimodal-service";

const podcastSchema = z.object({
	topic: z.string().trim().min(3, "Topic must be at least 3 characters").max(500),
	financialContext: z.string().trim().max(4000).optional(),
	tone: z.enum(["conversational", "analytical", "encouraging"]).optional(),
	chartImage: z
		.object({
			mimeType: z.enum(["image/png", "image/jpeg", "image/webp"]),
			base64Data: uploadedFile(MAX_DOCUMENT_BYTES),
		})
		.optional(),
	hostVoices: z
		.object({
			hostA: z.string().trim().min(1).max(60).optional(),
			hostB: z.string().trim().min(1).max(60).optional(),
		})
		.optional(),
});

export const POST = withAuth(withGemini({ failureMessage: "The podcast could not be created. Please try again." }, async (request: NextRequest, _user, available) => {
	const rawBody = await request.json().catch(() => null);
	const parsed = podcastSchema.safeParse(rawBody);
	if (!parsed.success) {
		return NextResponse.json(
			{
				success: false,
				error: "Invalid podcast generation request",
				details: parsed.error.issues.map((i) => i.message),
			},
			{ status: 400 },
		);
	}

	if (parsed.data.chartImage && !available.documents) return geminiNotAvailable();

	const result = await generateFinancialPodcast(parsed.data);

	return NextResponse.json({
		success: true,
		data: result,
	});
}));
