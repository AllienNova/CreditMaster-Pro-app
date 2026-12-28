/**
 * Whether a person's trading is stopped, whoever stopped it.
 *
 * Two records exist: the switch a person sets on the risk screen
 * (user_risk_settings.kill_switch) and the halt the server sets
 * (trading_accounts.trading_halted). Every path that places an order asks
 * here, so neither record can be missed.
 */
import { supabaseAdmin } from "@/lib/supabase/server";

export interface TradingStop {
  source: "user" | "server";
  message: string;
}

export const USER_STOP_MESSAGE =
  "Your kill switch is on. Turn it off on the risk screen to place orders.";
const SERVER_STOP_MESSAGE = "Trading is halted on your account.";

async function readOwnRow(
  table: string,
  column: string,
  userId: string,
): Promise<unknown> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabaseAdmin as any)
    .from(table)
    .select(column)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(`${table} read failed: ${error.message}`);
  return data?.[column];
}

/** Only an absent record or an explicit `active: false` counts as off. */
function isSwitchOn(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  return (value as { active?: unknown }).active !== false;
}

/** Throws when the switch cannot be read: unknown is not off. */
export async function isUserKillSwitchOn(userId: string): Promise<boolean> {
  return isSwitchOn(await readOwnRow("user_risk_settings", "kill_switch", userId));
}

/** Null when nothing stops trading. Throws when either record is unreadable. */
export async function readTradingStop(
  userId: string,
): Promise<TradingStop | null> {
  const [isUserStopped, halted] = await Promise.all([
    isUserKillSwitchOn(userId),
    readOwnRow("trading_accounts", "trading_halted", userId),
  ]);
  if (halted === true) return { source: "server", message: SERVER_STOP_MESSAGE };
  if (isUserStopped) return { source: "user", message: USER_STOP_MESSAGE };
  return null;
}
