/**
 * Financial Roadmap & Milestone Visual Studio API
 *
 * POST /api/ai/gemini/visual-studio
 * Uses `gemini-nano-banana-3` (`v1beta`) for 2K/4K goal posters, editable
 * layered SVG infographics (`svg_layering`), and transparent PNG badges.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withAuth } from "@/lib/auth/api-guard";
import { geminiNotAvailable, withGemini } from "@/lib/ai/gemini-access";
import { TOTAL_UPLOAD_MESSAGE, uploadedFile, withinTotalUploadLimit } from "@/lib/ai/upload-limit";
import {
	MAX_DOCUMENT_BYTES,
} from "@/lib/ai/gemini-intelligence-service";
import { generateFinancialVisual } from "@/lib/ai/gemini-multimodal-service";

const visualStudioSchema = z.object({
	preset: z.enum(["goal_poster", "svg_infographic", "milestone_badge"]),
	prompt: z.string().trim().min(3, "Prompt must be at least 3 characters").max(1500),
	aspectRatio: z.enum(["1:1", "3:4", "4:3", "16:9", "9:16"]).optional(),
	imageSize: z.enum(["1K", "2K", "4K"]).optional(),
	referenceImages: z
		.array(
			z.object({
				mimeType: z.enum(["image/png", "image/jpeg", "image/webp"]),
				base64Data: uploadedFile(MAX_DOCUMENT_BYTES),
			}),
		)
		.max(14)
		.refine(withinTotalUploadLimit, TOTAL_UPLOAD_MESSAGE)
		.optional(),
});

export const POST = withAuth(withGemini({ failureMessage: "The image could not be created. Please try again." }, async (request: NextRequest, _user, available) => {
	const rawBody = await request.json().catch(() => null);
	const parsed = visualStudioSchema.safeParse(rawBody);
	if (!parsed.success) {
		return NextResponse.json(
			{
				success: false,
				error: "Invalid visual studio request",
				details: parsed.error.issues.map((i) => i.message),
			},
			{ status: 400 },
		);
	}

	if (parsed.data.referenceImages?.length && !available.documents) return geminiNotAvailable();

	const result = await generateFinancialVisual(parsed.data);

	return NextResponse.json({
		success: true,
		data: result,
	});
}));
