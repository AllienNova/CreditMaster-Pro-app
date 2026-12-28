import {
  daysFromToday,
  describeDueDate,
  formatSyncTime,
  toCalendarDate,
} from "../calendarDate";

describe("calendarDate", () => {
  it("reads the calendar day, whatever the local time zone", () => {
    for (const value of [
      "2026-02-20",
      "2026-02-20T00:00:00.000Z",
      new Date("2026-02-20T00:00:00.000Z"),
    ]) {
      expect(toCalendarDate(value)).toEqual(new Date(2026, 1, 20));
    }
  });

  it("counts whole days from today", () => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 1, 20, 23, 30));
    try {
      expect(daysFromToday("2026-02-20")).toBe(0);
      expect(daysFromToday("2026-02-21")).toBe(1);
      expect(daysFromToday("2026-02-17")).toBe(-3);
      // Crosses the United States daylight-saving change.
      expect(daysFromToday("2026-03-20")).toBe(28);
    } finally {
      jest.useRealTimers();
    }
  });

  it("describes a due date in words", () => {
    expect(describeDueDate(0)).toBe("Due today");
    expect(describeDueDate(1)).toBe("Due in 1 day");
    expect(describeDueDate(5)).toBe("Due in 5 days");
    expect(describeDueDate(-1)).toBe("1 day overdue");
    expect(describeDueDate(-4)).toBe("4 days overdue");
  });

  it("does not print an invalid sync time", () => {
    expect(formatSyncTime("")).toBe("Unknown");
    const time = "2026-02-20T10:00:00.000Z";
    expect(formatSyncTime(time)).toBe(new Date(time).toLocaleString());
  });
});
