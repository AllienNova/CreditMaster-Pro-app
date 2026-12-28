import { readableType } from "../disputes/disputeLabels";

const TYPE_LABELS: Record<string, string> = {
  federal_direct_subsidized: "Direct Subsidized",
  federal_direct_unsubsidized: "Direct Unsubsidized",
  federal_plus_parent: "Parent PLUS",
  federal_plus_grad: "Grad PLUS",
  federal_perkins: "Perkins",
};

/** The database holds free text, so an unknown value is shown as it reads. */
export const loanTypeLabel = (type: string): string =>
  TYPE_LABELS[type] ?? (readableType(type) || "Type not recorded");

export const loanStatusLabel = (status: string): string =>
  readableType(status) || "Not recorded";
