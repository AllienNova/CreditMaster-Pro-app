/** Standard amortisation maths for the calculators. Rates are yearly percents. */

export const formatMoney = (value: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(value);

export function formatMonths(months: number): string {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const part = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  if (years === 0) return part(rest, "month");
  return rest === 0
    ? part(years, "year")
    : `${part(years, "year")} ${part(rest, "month")}`;
}

export function monthlyPayment(
  principal: number,
  ratePercent: number,
  months: number,
): number {
  if (principal <= 0 || months <= 0) return 0;
  const rate = ratePercent / 100 / 12;
  if (rate === 0) return principal / months;
  const growth = Math.pow(1 + rate, months);
  return (principal * rate * growth) / (growth - 1);
}

/** Null when the payment never clears the balance. */
export function payOff(
  balance: number,
  ratePercent: number,
  payment: number,
): { months: number; interest: number } | null {
  const rate = ratePercent / 100 / 12;
  if (balance <= 0) return { months: 0, interest: 0 };
  if (payment <= balance * rate) return null;
  let remaining = balance;
  let interest = 0;
  let months = 0;
  while (remaining > 0) {
    const charged = remaining * rate;
    interest += charged;
    remaining += charged - payment;
    months += 1;
  }
  return { months, interest };
}

/** Null when nothing is being set aside. Interest on savings is ignored. */
export function monthsToSave(
  goal: number,
  saved: number,
  perMonth: number,
): number | null {
  if (saved >= goal) return 0;
  return perMonth > 0 ? Math.ceil((goal - saved) / perMonth) : null;
}
