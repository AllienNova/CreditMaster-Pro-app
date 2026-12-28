import { NextResponse } from "next/server";

/** 501 for credit-builder figures the app has no real source for. */
export const creditBuilderUnavailable = (error: string) =>
  NextResponse.json({ success: false, error }, { status: 501 });
