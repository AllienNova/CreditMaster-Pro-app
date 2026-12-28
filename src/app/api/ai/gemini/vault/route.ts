/**
 * Unified Cross-Modal Evidence Vault API (`gemini-embedding-2`)
 *
 * GET  /api/ai/gemini/vault?q=...&topK=5  -> Semantic search or list user's vault
 * POST /api/ai/gemini/vault               -> Index text or multimodal artifact
 * Strictly scoped to `user.id` from `withAuth` (zero IDOR).
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, type AuthedUser } from "@/lib/auth/api-guard";
import { geminiNotAvailable, withGemini } from "@/lib/ai/gemini-access";
import { uploadedFile } from "@/lib/ai/upload-limit";
import {
	MAX_DOCUMENT_BYTES,
} from "@/lib/ai/gemini-intelligence-service";
import {
	indexVaultArtifact,
	listVaultArtifacts,
	searchVaultArtifacts,
} from "@/lib/ai/gemini-multimodal-service";

const indexVaultSchema = z.object({
	title: z.string().trim().min(2, "Title must be at least 2 characters").max(160),
	modality: z.enum(["text", "image", "document", "audio", "video"]),
	summary: z.string().trim().min(3, "Summary must be at least 3 characters").max(4000),
	mimeType: z.string().trim().max(120).optional(),
	base64Data: uploadedFile(MAX_DOCUMENT_BYTES)
		.optional(),
	tags: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
});

export const GET = withAuth(withGemini({ need: "vault", failureMessage: "The vault could not be searched. Please try again." }, async (request: NextRequest, user: AuthedUser) => {
	const query = request.nextUrl.searchParams.get("q")?.trim() || "";
	const topKRaw = Number(request.nextUrl.searchParams.get("topK") || "5");
	const topK = Number.isFinite(topKRaw) ? Math.max(1, Math.min(20, topKRaw)) : 5;

	if (!query) {
		const items = listVaultArtifacts(user.id);
		return NextResponse.json({
			success: true,
			data: {
				mode: "list" as const,
				items,
			},
		});
	}

	const matches = await searchVaultArtifacts({
		userId: user.id,
		query,
		topK,
	});

	return NextResponse.json({
		success: true,
		data: {
			mode: "search" as const,
			items: matches,
		},
	});
}));

export const POST = withAuth(withGemini({ need: "vault", failureMessage: "The item could not be saved. Please try again." }, async (request: NextRequest, user: AuthedUser, available) => {
	const rawBody = await request.json().catch(() => null);
	const parsed = indexVaultSchema.safeParse(rawBody);
	if (!parsed.success) {
		return NextResponse.json(
			{
				success: false,
				error: "Invalid vault indexing request",
				details: parsed.error.issues.map((i) => i.message),
			},
			{ status: 400 },
		);
	}

	if (parsed.data.base64Data && !available.documents) return geminiNotAvailable();

	const item = await indexVaultArtifact({
		userId: user.id,
		...parsed.data,
	});

	return NextResponse.json({
		success: true,
		data: item,
	});
}));
