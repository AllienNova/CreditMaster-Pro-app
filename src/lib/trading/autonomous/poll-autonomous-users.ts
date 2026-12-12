/**
 * One poll of trading_accounts for the Fly.io autonomous service: start a
 * scheduler for each active AUTONOMOUS account that is not halted, and stop
 * every scheduler whose account left that set. Kept out of standalone-server.ts
 * (which starts the server on import) so the real logic is testable.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AutonomousScheduler } from "./autonomous-scheduler";

export interface ManagedScheduler {
  scheduler: AutonomousScheduler;
  userId: string;
  startedAt: number;
}

export interface PollDependencies {
  supabase: SupabaseClient;
  schedulers: Map<string, ManagedScheduler>;
  createScheduler: (userId: string) => AutonomousScheduler;
}

export async function pollAutonomousUsers({ supabase, schedulers, createScheduler }: PollDependencies): Promise<void> {
  // The column is `operating_mode` ('watch' | 'guided' | 'autonomous', see
  // 20260226_trading_modes_compliance.sql:17); `current_mode` has never
  // existed. Naming it errored the whole query, so this poll found zero
  // autonomous users on every tick and NO scheduler was ever started — the
  // autonomous loop was completely inert, and the only symptom was a log
  // line. `config` does not exist either: AutonomousConfig is scheduler
  // tuning (cron expressions, scan limits) and is deliberately optional, so
  // the scheduler falls back to its own defaults.
  const { data: accounts, error } = await supabase
    .from("trading_accounts")
    .select("user_id, operating_mode")
    .eq("operating_mode", "autonomous")
    .eq("is_active", true)
    // R-TRD-01: a halted account drops out of the set, so its scheduler is
    // stopped on this poll.
    .eq("trading_halted", false);

  if (error) {
    console.error("[poll] Failed to fetch trading accounts:", error.message);
    return;
  }

  const activeUserIds = new Set((accounts || []).map((a) => a.user_id));

  // Start schedulers for new AUTONOMOUS users
  for (const account of accounts || []) {
    if (!schedulers.has(account.user_id)) {
      console.log(`[poll] Starting scheduler for user ${account.user_id}`);
      // No per-user scheduler config is persisted anywhere; createAutonomous
      // Scheduler's `config` param is optional and defaults are applied
      // internally. Passing `account.config` read a column that does not
      // exist and always evaluated to `{}` regardless.
      const scheduler = createScheduler(account.user_id);
      const result = await scheduler.start();

      if (result.success) {
        schedulers.set(account.user_id, {
          scheduler,
          userId: account.user_id,
          startedAt: Date.now(),
        });
        console.log(`[poll] Scheduler started for user ${account.user_id}`);
      } else {
        console.error(
          `[poll] Failed to start scheduler for ${account.user_id}: ${result.error}`,
        );
      }
    }
  }

  // Stop schedulers for users no longer in AUTONOMOUS mode
  for (const [userId, managed] of schedulers.entries()) {
    if (!activeUserIds.has(userId)) {
      console.log(
        `[poll] User ${userId} no longer in AUTONOMOUS mode, stopping scheduler`,
      );
      await managed.scheduler.stop();
      schedulers.delete(userId);
    }
  }
}
