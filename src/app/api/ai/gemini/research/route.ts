/**
 * Grounded & Deep Financial Research API
 *
 * POST /api/ai/gemini/research
 * Supports:
 * - mode: "grounded" -> `gemini-4-hydrogen` + Google Search grounding + stateful `previousInteractionId`
 * - mode: "deep"     -> `deep-research-preview-04-2026` background agent
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, type AuthedUser } from "@/lib/auth/api-guard";
import { withGemini } from "@/lib/ai/gemini-access";
import {
	runGroundedFinancialResearch,
	startDeepResearch,
} from "@/lib/ai/gemini-intelligence-service";

const researchSchema = z.object({
	query: z.string().trim().min(3, "Query must be at least 3 characters").max(2000),
	mode: z.enum(["grounded", "deep"]).default("grounded"),
	previousInteractionId: z.string().trim().min(1).max(400).optional(),
	focusArea: z.string().trim().max(120).optional(),
});

export const POST = withAuth(withGemini({ failureMessage: "The research could not be completed. Please try again." }, async (request: NextRequest, user: AuthedUser) => {
	const rawBody = await request.json().catch(() => null);
	const parsed = researchSchema.safeParse(rawBody);
	if (!parsed.success) {
		return NextResponse.json(
			{
				success: false,
				error: "Invalid research request",
				details: parsed.error.issues.map((i) => i.message),
			},
			{ status: 400 },
		);
	}

	if (parsed.data.mode === "deep") {
		const job = await startDeepResearch({
			userId: user.id,
			query: parsed.data.query,
		});
		return NextResponse.json({
			success: true,
			data: job,
		});
	}

	const result = await runGroundedFinancialResearch({
		userId: user.id,
		query: parsed.data.query,
		previousInteractionId: parsed.data.previousInteractionId,
		focusArea: parsed.data.focusArea,
	});

	return NextResponse.json({
		success: true,
		data: result,
	});
}));
