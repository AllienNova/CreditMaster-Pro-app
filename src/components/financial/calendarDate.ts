const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Bank transactions and bill due dates are days, not instants. The API sends
 * them as UTC midnight in JSON, so `new Date()` shows the previous day anywhere
 * west of Greenwich. This reads the calendar day itself.
 */
export function toCalendarDate(value: string | Date): Date {
  const iso = value instanceof Date ? value.toISOString() : value;
  const [year, month, day] = iso.slice(0, 10).split("-").map(Number);
  return new Date(year, month - 1, day);
}

/** Whole days from today to `value`; negative once the day has passed. */
export function daysFromToday(value: string | Date): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  // Rounded because a daylight-saving change makes one day 23 or 25 hours.
  return Math.round(
    (toCalendarDate(value).getTime() - today.getTime()) / MS_PER_DAY,
  );
}

export function describeDueDate(days: number): string {
  if (days === 0) return "Due today";
  const count = Math.abs(days);
  const unit = count === 1 ? "day" : "days";
  return days < 0 ? `${count} ${unit} overdue` : `Due in ${count} ${unit}`;
}

/** A sync time is an instant, unlike the days above. */
export function formatSyncTime(value: string | Date): string {
  const time = new Date(value);
  return Number.isNaN(time.getTime()) ? "Unknown" : time.toLocaleString();
}
