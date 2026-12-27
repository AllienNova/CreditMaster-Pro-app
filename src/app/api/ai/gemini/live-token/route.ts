/**
 * Gemini 4 Live Voice Coach Ephemeral Token API
 *
 * POST /api/ai/gemini/live-token
 * Issues a short-lived ephemeral token so the web/mobile client can connect
 * directly to the Gemini Live API (`gemini-4-live`, v1beta) without exposing
 * GEMINI_API_KEY in client code.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, type AuthedUser } from "@/lib/auth/api-guard";
import { withGemini } from "@/lib/ai/gemini-access";
import {
	createLiveCoachSessionToken,
	SUPPORTED_LIVE_VOICES,
} from "@/lib/ai/gemini-intelligence-service";

const liveTokenSchema = z.object({
	voiceName: z.enum(SUPPORTED_LIVE_VOICES).optional(),
	focusArea: z.string().trim().min(1).max(120).optional(),
	contextSummary: z.string().trim().max(500).optional(),
	mode: z.enum(["coach", "live_transcribe", "screen_copilot"]).optional(),
	proactiveVideo: z.boolean().optional(),
});

export const POST = withAuth(withGemini({ failureMessage: "The voice session could not be started. Please try again." }, async (request: NextRequest, user: AuthedUser) => {
	const rawBody = await request.json().catch(() => ({}));
	const parsed = liveTokenSchema.safeParse(rawBody);
	if (!parsed.success) {
		return NextResponse.json(
			{
				success: false,
				error: "Invalid request payload",
				details: parsed.error.issues.map((i) => i.message),
			},
			{ status: 400 },
		);
	}

	const session = await createLiveCoachSessionToken({
		userId: user.id,
		voiceName: parsed.data.voiceName,
		focusArea: parsed.data.focusArea,
		contextSummary: parsed.data.contextSummary,
		mode: parsed.data.mode,
		proactiveVideo: parsed.data.proactiveVideo,
	});

	return NextResponse.json({
		success: true,
		data: session,
	});
}));
