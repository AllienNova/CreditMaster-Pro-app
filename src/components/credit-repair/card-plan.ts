/**
 * The arithmetic behind the card utilization and payment timing tools.
 *
 * It works only on balances, limits and dates the reader has on file or typed
 * in. It never turns a change in utilization into a number of score points: no
 * scoring model publishes that conversion.
 */

/** Utilization the paydown amounts aim for. */
export const TARGET_PERCENT = 10;
/** Days before the statement closes to pay by, so the payment can post. */
export const LEAD_DAYS = 3;

export interface CardFigures {
  name: string;
  balance: number;
  limit: number;
}

export interface PlannedPayment {
  name: string;
  payment: number;
  newBalance: number;
  newPercent: number;
}

export interface PaymentPlan {
  payments: PlannedPayment[];
  before: number;
  after: number;
  unspent: number;
}

export const percentUsed = (balance: number, limit: number): number =>
  limit > 0 ? Math.round((balance / limit) * 100) : 0;

const sum = (values: number[]) => values.reduce((total, v) => total + v, 0);

export function overallPercent(cards: CardFigures[]): number {
  return percentUsed(
    sum(cards.map((c) => c.balance)),
    sum(cards.map((c) => c.limit)),
  );
}

/** What it takes to bring one card down to the target. Never negative. */
export const amountToTarget = (card: CardFigures): number =>
  Math.max(0, Math.ceil(card.balance - card.limit * (TARGET_PERCENT / 100)));

/**
 * Splits the cash across cards, most-used card first, taking each one to the
 * target. If every card reaches it, what is left clears balances in the same
 * order.
 */
export function planPayments(cards: CardFigures[], cash: number): PaymentPlan {
  const ordered = [...cards].sort(
    (a, b) => b.balance / b.limit - a.balance / a.limit,
  );
  let remaining = cash;
  const spend = (wanted: number) => {
    const amount = Math.min(remaining, wanted);
    remaining -= amount;
    return amount;
  };
  const toTarget = ordered.map((card) => spend(amountToTarget(card)));
  const totals = ordered.map(
    (card, i) => toTarget[i] + spend(card.balance - toTarget[i]),
  );

  const payments = ordered.map((card, i) => ({
    name: card.name,
    payment: totals[i],
    newBalance: card.balance - totals[i],
    newPercent: percentUsed(card.balance - totals[i], card.limit),
  }));

  return {
    payments,
    before: overallPercent(cards),
    after: overallPercent(
      ordered.map((card, i) => ({ ...card, balance: card.balance - totals[i] })),
    ),
    unspent: remaining,
  };
}

const daysInMonth = (year: number, month: number) =>
  new Date(year, month + 1, 0).getDate();

/**
 * The next time a statement closes on `day`, counting today. A day the month
 * does not have (the 31st in April) falls on that month's last day.
 */
export function nextStatementDate(day: number, today: Date): Date {
  const year = today.getFullYear();
  const month = today.getMonth();
  const thisMonth = Math.min(day, daysInMonth(year, month));
  if (thisMonth >= today.getDate()) return new Date(year, month, thisMonth);
  return new Date(year, month + 1, Math.min(day, daysInMonth(year, month + 1)));
}

export interface PayBy {
  statement: Date;
  /** Never before today: if the lead time has passed, pay today. */
  payBy: Date;
}

export function payByDate(day: number, today: Date): PayBy {
  const statement = nextStatementDate(day, today);
  const ideal = new Date(
    statement.getFullYear(),
    statement.getMonth(),
    statement.getDate() - LEAD_DAYS,
  );
  const start = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );
  return { statement, payBy: ideal < start ? start : ideal };
}
