import { redirect } from "next/navigation";

/**
 * This page listed two real cards with undated, unsourced terms. The secured card
 * guide explains how they work and checks the terms the reader enters.
 */
export default function SecuredCardsRedirect(): never {
  redirect("/credit-builder/secured-card");
}
