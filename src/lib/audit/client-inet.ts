/**
 * The client address to store on an audit row.
 *
 * `audit_logs.ip_address` is `inet`: Postgres refuses anything but a single
 * address, so writing a raw header (a proxy chain "203.0.113.7, 10.0.0.1",
 * or the "unknown" fallback used for rate-limit keys) fails the whole insert
 * and the audit row is lost. Only the left-most hop is kept, and only when
 * it is an address; otherwise the row stores none.
 */

import { isIP } from "node:net";
import type { NextRequest } from "next/server";

export function toInet(value: string | null | undefined): string | null {
  const firstHop = value?.split(",")[0]?.trim();
  // isIP accepts an IPv6 zone index ("fe80::1%eth0"); inet does not.
  return firstHop && !firstHop.includes("%") && isIP(firstHop) !== 0 ? firstHop : null;
}

export function clientInet(request: NextRequest): string | null {
  return (
    toInet(request.headers.get("x-forwarded-for")) ??
    toInet(request.headers.get("x-real-ip"))
  );
}
