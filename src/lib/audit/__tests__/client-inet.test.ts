/**
 * The address an audit row may store: one Postgres `inet` accepts, or none.
 * A raw header used to be written as is; "unknown" or a proxy chain failed
 * the insert, and the audit row was lost. The column's side of this is
 * pinned in supabase/tests/audit_rows_test.sql.
 */

import type { NextRequest } from "next/server";
import { clientInet, toInet } from "../client-inet";

const request = (headers: Record<string, string>) =>
  ({ headers: new Headers(headers) }) as unknown as NextRequest;

describe("toInet", () => {
  it.each([
    ["an IPv4 address", "203.0.113.7", "203.0.113.7"],
    ["an IPv6 address", "2001:db8::1", "2001:db8::1"],
    ["an IPv4-mapped IPv6 address", "::ffff:127.0.0.1", "::ffff:127.0.0.1"],
    ["the client's hop of a proxy chain", "203.0.113.7, 10.0.0.1, 10.0.0.2", "203.0.113.7"],
    ["a hop with spaces around it", "  203.0.113.7  ", "203.0.113.7"],
  ])("keeps %s", (_case, value, expected) => {
    expect(toInet(value)).toBe(expected);
  });

  it.each([
    ["the rate-limit fallback", "unknown"],
    ["a chain whose first hop is not an address", "unknown, 10.0.0.1"],
    ["an IPv6 address with a zone index", "fe80::1%eth0"],
    ["a bracketed IPv6 address", "[::1]"],
    ["an address with a port", "203.0.113.7:443"],
    ["an empty header", ""],
    ["no header", null],
    ["nothing", undefined],
  ])("stores none for %s", (_case, value) => {
    expect(toInet(value)).toBeNull();
  });
});

describe("clientInet", () => {
  it("prefers the forwarded client over x-real-ip", () => {
    expect(
      clientInet(request({ "x-forwarded-for": "203.0.113.7, 10.0.0.1", "x-real-ip": "198.51.100.1" })),
    ).toBe("203.0.113.7");
  });

  it("falls back to x-real-ip when the forwarded value is not an address", () => {
    expect(clientInet(request({ "x-forwarded-for": "unknown", "x-real-ip": "198.51.100.1" }))).toBe(
      "198.51.100.1",
    );
  });

  it("stores none when neither header holds an address", () => {
    expect(clientInet(request({}))).toBeNull();
    expect(clientInet(request({ "x-real-ip": "proxy" }))).toBeNull();
  });
});
