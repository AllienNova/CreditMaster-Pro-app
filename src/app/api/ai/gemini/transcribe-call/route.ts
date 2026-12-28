/**
 * Lender / Collector Call & Portal Recording Shield API
 *
 * POST /api/ai/gemini/transcribe-call
 * Uses `gemini-3.5-transcribe` (audio diarization) or `gemini-4-hydrogen`
 * (`processing: "agentic"` for portal videos) + `gemini-decision-1` FDCPA/FCRA triage.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withAuth } from "@/lib/auth/api-guard";
import { withGemini } from "@/lib/ai/gemini-access";
import { uploadedFile } from "@/lib/ai/upload-limit";
import {
	analyzeCallOrPortalRecording,
	MAX_MEDIA_BYTES,
} from "@/lib/ai/gemini-multimodal-service";

const ALLOWED_AUDIO_MIMES = [
	"audio/wav",
	"audio/mp3",
	"audio/mpeg",
	"audio/m4a",
	"audio/mp4",
	"audio/aac",
	"audio/ogg",
	"audio/flac",
	"audio/webm",
] as const;

const ALLOWED_VIDEO_MIMES = [
	"video/mp4",
	"video/webm",
	"video/mov",
	"video/quicktime",
] as const;

const transcribeCallSchema = z.object({
	mediaKind: z.enum(["audio", "video"]),
	mimeType: z.enum([...ALLOWED_AUDIO_MIMES, ...ALLOWED_VIDEO_MIMES]),
	base64Data: uploadedFile(MAX_MEDIA_BYTES),
	fileName: z.string().trim().max(180).optional(),
	transcriptionMode: z.enum(["smart", "verbatim"]).optional(),
	counterparty: z.string().trim().max(150).optional(),
	customVocabulary: z.array(z.string().trim().min(1).max(60)).max(50).optional(),
}).refine((body) => body.mimeType.startsWith(`${body.mediaKind}/`), {
	message: "The file type does not match the kind of recording",
});

export const POST = withAuth(withGemini({ need: "documents", failureMessage: "The recording could not be analyzed. Please try again." }, async (request: NextRequest) => {
	const rawBody = await request.json().catch(() => null);
	const parsed = transcribeCallSchema.safeParse(rawBody);
	if (!parsed.success) {
		return NextResponse.json(
			{
				success: false,
				error: "Invalid call or portal recording request",
				details: parsed.error.issues.map((i) => i.message),
			},
			{ status: 400 },
		);
	}

	const result = await analyzeCallOrPortalRecording(parsed.data);

	return NextResponse.json({
		success: true,
		data: result,
	});
}));
