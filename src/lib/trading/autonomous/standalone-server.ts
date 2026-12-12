/**
 * Autonomous Trading Standalone Server
 *
 * Entry point for the Fly.io autonomous trading service.
 * Polls for users in AUTONOMOUS mode and manages per-user scheduler instances.
 * Runs independently of the Next.js app as a standalone Node.js process.
 *
 * Environment variables:
 *   NEXT_PUBLIC_SUPABASE_URL  — Supabase project URL
 *   SUPABASE_SERVICE_ROLE_KEY — Supabase service role key (bypasses RLS)
 *   STANDALONE_MODE           — Must be "true" (set by Dockerfile)
 *   PORT                      — HTTP port for health/metrics (default: 8080)
 *   POLL_INTERVAL_MS          — User poll interval in ms (default: 60000)
 */

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import http from "node:http";
import {
  AutonomousScheduler,
  createAutonomousScheduler,
} from "./autonomous-scheduler";
import type { ServiceState } from "./autonomous-types";
import { pollAutonomousUsers, type ManagedScheduler } from "./poll-autonomous-users";

// ============================================================================
// CONFIGURATION
// ============================================================================

const PORT = parseInt(process.env.PORT || "8080", 10);
const POLL_INTERVAL_MS = parseInt(
  process.env.POLL_INTERVAL_MS || "60000",
  10,
);

// ============================================================================
// SUPABASE ADMIN CLIENT (standalone — no cookies)
// ============================================================================

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error(
      "Missing required env: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY",
    );
  }

  return createSupabaseClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

// ============================================================================
// SCHEDULER MANAGER
// ============================================================================

const schedulers = new Map<string, ManagedScheduler>();
let pollTimer: ReturnType<typeof setInterval> | null = null;
let isShuttingDown = false;

/**
 * Poll trading_accounts for users in AUTONOMOUS mode (poll-autonomous-users.ts).
 */
async function pollForAutonomousUsers(): Promise<void> {
  if (isShuttingDown) return;

  try {
    await pollAutonomousUsers({
      supabase: getSupabaseAdmin(),
      schedulers,
      createScheduler: createAutonomousScheduler,
    });
  } catch (err) {
    console.error("[poll] Unexpected error:", err);
  }
}

// ============================================================================
// HEALTH CHECK HTTP SERVER
// ============================================================================

function getServiceMetrics(): {
  status: string;
  uptime: number;
  schedulerCount: number;
  schedulers: Array<{ userId: string; state: ServiceState }>;
} {
  const schedulerStates: Array<{ userId: string; state: ServiceState }> = [];
  for (const [userId, managed] of schedulers.entries()) {
    schedulerStates.push({
      userId,
      state: managed.scheduler.getState(),
    });
  }

  return {
    status: isShuttingDown ? "shutting_down" : "healthy",
    uptime: process.uptime(),
    schedulerCount: schedulers.size,
    schedulers: schedulerStates,
  };
}

const server = http.createServer((req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    const metrics = getServiceMetrics();
    const statusCode = metrics.status === "healthy" ? 200 : 503;
    res.writeHead(statusCode, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: statusCode === 200, ...metrics }));
    return;
  }

  if (req.method === "GET" && req.url === "/metrics") {
    const metrics = getServiceMetrics();
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(metrics));
    return;
  }

  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "Not found" }));
});

// ============================================================================
// LIFECYCLE
// ============================================================================

async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(`[shutdown] Received ${signal}, stopping gracefully...`);

  // Stop polling
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }

  // Stop all schedulers
  const stopPromises = Array.from(schedulers.values()).map(async (managed) => {
    console.log(`[shutdown] Stopping scheduler for user ${managed.userId}`);
    await managed.scheduler.stop();
  });

  await Promise.allSettled(stopPromises);
  schedulers.clear();

  // Close HTTP server
  server.close(() => {
    console.log("[shutdown] HTTP server closed");
    process.exit(0);
  });

  // Force exit after 10s
  setTimeout(() => {
    console.error("[shutdown] Forced exit after timeout");
    process.exit(1);
  }, 10_000).unref();
}

async function main(): Promise<void> {
  console.log("=== Fynvita Autonomous Trading Service ===");
  console.log(`Port: ${PORT}`);
  console.log(`Poll interval: ${POLL_INTERVAL_MS}ms`);
  console.log(`Supabase URL: ${process.env.NEXT_PUBLIC_SUPABASE_URL}`);

  // Validate env
  getSupabaseAdmin();

  // Start HTTP health server
  server.listen(PORT, () => {
    console.log(`[server] Health check listening on :${PORT}`);
  });

  // Initial poll
  await pollForAutonomousUsers();

  // Schedule recurring polls
  pollTimer = setInterval(pollForAutonomousUsers, POLL_INTERVAL_MS);

  console.log("[server] Autonomous trading service started");
}

// Signal handlers
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

// Start
main().catch((err) => {
  console.error("[fatal] Failed to start:", err);
  process.exit(1);
});
