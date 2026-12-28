import { NextResponse } from "next/server";

/**
 * Every chat message costs model calls, so the limit covers the user across
 * both endpoints that send one. Counts are per server process.
 */
const MAX_MESSAGES_PER_WINDOW = 20;
const WINDOW_MS = 60_000;

const windows = new Map<string, { count: number; resetTime: number }>();

function dropExpiredWindows(now: number): void {
  for (const [userId, window] of windows) {
    if (now > window.resetTime) windows.delete(userId);
  }
}

/**
 * Counts one message.
 *
 * @returns a 429 to return immediately, or null when the message may be sent.
 */
export function denyIfChatRateLimited(userId: string): NextResponse | null {
  const now = Date.now();
  dropExpiredWindows(now);

  const current = windows.get(userId);
  if (!current) {
    windows.set(userId, { count: 1, resetTime: now + WINDOW_MS });
    return null;
  }

  if (current.count < MAX_MESSAGES_PER_WINDOW) {
    current.count += 1;
    return null;
  }

  const retryAfter = Math.max(1, Math.ceil((current.resetTime - now) / 1000));
  return NextResponse.json(
    {
      error: "Rate limit exceeded",
      message: `Too many messages. Try again in ${retryAfter} seconds.`,
      retryAfter,
    },
    { status: 429, headers: { "Retry-After": String(retryAfter) } },
  );
}
