/**
 * Whether a live (real-money) order may leave the system at all.
 *
 * ADR-0026 contains live trading: Fynvita's own broker keys never place a
 * user's order. ADR-0034 brings live orders back on the user's own account
 * (Linked or Fynvita Brokerage Account) behind trading_live_orders. Until that
 * per-user account exists, every live order is refused here, and both the
 * orders route and the PCTT trading service ask this one function.
 */
import { isFlagEnabledFailClosed } from "@/lib/flags";

export type LiveOrderRefusal = "flag_off" | "no_user_broker_account";

export type LiveOrderDecision =
  | { allowed: true }
  | { allowed: false; reason: LiveOrderRefusal; message: string };

const MESSAGES: Record<LiveOrderRefusal, string> = {
  flag_off: "Live orders are turned off.",
  no_user_broker_account: "Live orders need your own brokerage account, which is not available yet.",
};

function refuse(reason: LiveOrderRefusal): LiveOrderDecision {
  return { allowed: false, reason, message: MESSAGES[reason] };
}

export async function decideLiveOrder(): Promise<LiveOrderDecision> {
  if (!(await isFlagEnabledFailClosed("trading_live_orders"))) return refuse("flag_off");
  // No per-user broker credential store exists yet (ADR-0034); with the flag
  // on, the answer is still no rather than a fallback to platform keys.
  return refuse("no_user_broker_account");
}
