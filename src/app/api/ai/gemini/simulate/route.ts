/**
 * Verified Quantitative Financial Simulator API
 *
 * POST /api/ai/gemini/simulate
 * Runs `gemini-4-hydrogen` with sandboxed Python `code_execution` and stateful
 * `previousInteractionId` chaining for verified math and Matplotlib charts.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withAuth } from "@/lib/auth/api-guard";
import { geminiNotAvailable, withGemini } from "@/lib/ai/gemini-access";
import {
	MAX_DOCUMENT_BYTES,
	SUPPORTED_MULTIMODAL_DOCUMENT_MIME_TYPES,
} from "@/lib/ai/gemini-intelligence-service";
import { runVerifiedFinancialSimulation } from "@/lib/ai/gemini-multimodal-service";

const simulateSchema = z.object({
	scenarioType: z
		.enum([
			"debt_payoff",
			"refinance_breakeven",
			"retirement_monte_carlo",
			"credit_utilization",
			"custom",
		])
		.default("custom"),
	prompt: z.string().trim().min(5, "Scenario prompt must be at least 5 characters").max(4000),
	previousInteractionId: z.string().trim().min(1).max(400).optional(),
	attachment: z
		.object({
			mimeType: z.enum(SUPPORTED_MULTIMODAL_DOCUMENT_MIME_TYPES),
			base64Data: z
				.string()
				.min(1)
				.max(Math.ceil(MAX_DOCUMENT_BYTES * 1.45)),
			fileName: z.string().trim().max(180).optional(),
		})
		.optional(),
});

export const POST = withAuth(withGemini({ failureMessage: "The simulation could not be completed. Please try again." }, async (request: NextRequest, user, available) => {
	const rawBody = await request.json().catch(() => null);
	const parsed = simulateSchema.safeParse(rawBody);
	if (!parsed.success) {
		return NextResponse.json(
			{
				success: false,
				error: "Invalid quantitative simulation request",
				details: parsed.error.issues.map((i) => i.message),
			},
			{ status: 400 },
		);
	}

	if (parsed.data.attachment && !available.documents) return geminiNotAvailable();

	const result = await runVerifiedFinancialSimulation({ userId: user.id, ...parsed.data });

	return NextResponse.json({
		success: true,
		data: result,
	});
}));
