/**
 * Fynvita has no connection to the Department of Education or to any loan
 * servicer.
 *
 * The federal routes used to answer from stubs: every application came back
 * "submitted" with an invented ID although nothing was sent, every borrower
 * was "eligible", and every application was "In Progress". Someone in default
 * could have stopped looking for real help. The routes answer 501 until a real
 * connection exists.
 */

import { NextResponse } from "next/server";

const OFFICIAL_SITE = "studentaid.gov";

export const federalProgramsUnavailable = (whatDidNotHappen: string) =>
  NextResponse.json(
    {
      success: false,
      error: `Fynvita is not connected to federal student aid. ${whatDidNotHappen} Use ${OFFICIAL_SITE} or contact your loan servicer.`,
    },
    { status: 501 },
  );
