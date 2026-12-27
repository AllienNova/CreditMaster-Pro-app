/**
 * Deep Financial Research Status API
 *
 * GET /api/ai/gemini/research/[id]
 * Polls a background Deep Research interaction owned by the authenticated user.
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth, type AuthedUser } from "@/lib/auth/api-guard";
import { withGemini } from "@/lib/ai/gemini-access";
import { getDeepResearchStatus } from "@/lib/ai/gemini-intelligence-service";

function interactionIdFrom(request: NextRequest): string {
	return decodeURIComponent(request.nextUrl.pathname.split("/").pop() || "");
}

export const GET = withAuth(withGemini({ metered: false, failureMessage: "The research could not be loaded. Please try again." }, async (request: NextRequest, user: AuthedUser) => {
	const interactionId = interactionIdFrom(request);
	if (!interactionId || interactionId.length > 400) {
		return NextResponse.json(
			{
				success: false,
				error: "Valid interaction ID is required",
			},
			{ status: 400 },
		);
	}

	const status = await getDeepResearchStatus({
		userId: user.id,
		interactionId,
	});

	return NextResponse.json({
		success: true,
		data: status,
	});
}));
