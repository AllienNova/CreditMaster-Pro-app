/**
 * Admin settings: not available.
 *
 * This route kept its values in process memory, merged any posted body into
 * them and answered success, while nothing in the platform read them (SF-26).
 * An admin could switch on maintenance mode and leave the site open. It
 * answers 501 until a stored setting exists that something enforces.
 */

import { NextResponse } from "next/server";
import { withRole } from "@/lib/auth/api-guard";

const notAvailable = async () =>
  NextResponse.json(
    { error: "Platform settings cannot be read or changed here yet. Nothing was saved." },
    { status: 501 },
  );

export const GET = withRole("admin", notAvailable);
export const POST = withRole("admin", notAvailable);
