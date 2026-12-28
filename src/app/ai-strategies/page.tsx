import { redirect } from "next/navigation";

/**
 * Loan strategies never loaded for anyone: the page sent a loan ID and the
 * route required the loans themselves. Behind it was one fixed answer for
 * every loan, with an invented confidence. Old links go to the loans.
 */
export default function AIStrategiesRedirect(): never {
  redirect("/student-loans");
}
