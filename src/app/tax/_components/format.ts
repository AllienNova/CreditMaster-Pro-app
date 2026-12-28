const USD = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

export const formatMoney = (amount: number) => USD.format(amount);

/** With cents, for checking a figure against the paper it came from. */
export const formatExactMoney = (amount: number) =>
  amount.toLocaleString("en-US", { style: "currency", currency: "USD" });

export const formatRate = (rate: number) => `${(rate * 100).toFixed(1)}%`;

/** Deadlines are calendar days, so the reader's time zone must not move them. */
export const formatDay = (isoDate: string) =>
  new Date(isoDate).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

/** A typed amount as a number. Blank is null, anything unreadable is NaN. */
export function parseAmount(text: string): number | null {
  const cleaned = text.replace(/[$,\s]/g, "");
  return cleaned === "" ? null : Number(cleaned);
}

const LAST_DAY_OF_JANUARY_PAYMENT = 18;

/**
 * The tax year someone is most likely dealing with. The last payment for a
 * year is due in the following January, so that year stays first until then.
 */
export function currentPaymentYear(now: Date = new Date()): number {
  const beforeLastPayment =
    now.getMonth() === 0 && now.getDate() <= LAST_DAY_OF_JANUARY_PAYMENT;
  return now.getFullYear() - (beforeLastPayment ? 1 : 0);
}
