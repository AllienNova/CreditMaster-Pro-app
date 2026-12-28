/**
 * Financial Chat API - Main Endpoint
 *
 * Phase 6.1.4: POST endpoint for sending a message and getting the reply
 */

import { NextRequest, NextResponse } from "next/server";
import { withAuth, type AuthedUser } from "@/lib/auth/api-guard";
import {
  denyUnlessSessionOwned,
  SESSION_UUID_REGEX,
} from "@/lib/ai/chat-session-access";
import { denyIfChatRateLimited } from "@/lib/ai/chat-rate-limit";
import { FinancialChatEngine } from "@/lib/ai/financial-chat-engine";
import { SendMessageRequest } from "@/lib/ai/types/financial-chat.types";

/**
 * POST /api/chat/financial
 * Send a message and get AI response
 */
export const POST = withAuth(async (request: NextRequest, user: AuthedUser) => {
  try {
    const limited = denyIfChatRateLimited(user.id);
    if (limited) return limited;

    // Parse and validate request body
    const body: SendMessageRequest = await request.json();

    if (!body.sessionId || typeof body.sessionId !== "string") {
      return NextResponse.json(
        {
          error: "Validation error",
          message: "sessionId is required and must be a string",
        },
        { status: 400 },
      );
    }

    if (
      !body.message ||
      typeof body.message !== "string" ||
      body.message.trim().length === 0
    ) {
      return NextResponse.json(
        {
          error: "Validation error",
          message: "message is required and cannot be empty",
        },
        { status: 400 },
      );
    }

    if (body.message.length > 2000) {
      return NextResponse.json(
        {
          error: "Validation error",
          message: "message cannot exceed 2000 characters",
        },
        { status: 400 },
      );
    }

    if (!SESSION_UUID_REGEX.test(body.sessionId)) {
      return NextResponse.json(
        { error: "Validation error", message: "Invalid session ID format" },
        { status: 400 },
      );
    }

    const denied = await denyUnlessSessionOwned(body.sessionId, user.id);
    if (denied) return denied;

    // Initialize chat engine
    const chatEngine = new FinancialChatEngine();

    // `streaming` is accepted but not supported: the whole reply comes at once.
    const response = await chatEngine.sendMessage(body.sessionId, body.message);
    return NextResponse.json(response, { status: 200 });
  } catch (error: unknown) {
    console.error("Chat API error:", error);

    // Handle specific error types
    const errorMessage =
      error instanceof Error ? error.message : "Unknown error";
    if (errorMessage.includes("Session not found")) {
      return NextResponse.json(
        { error: "Not found", message: errorMessage },
        { status: 404 },
      );
    }

    return NextResponse.json(
      {
        error: "Internal server error",
        message: "An error occurred while processing your request",
      },
      { status: 500 },
    );
  }
});
