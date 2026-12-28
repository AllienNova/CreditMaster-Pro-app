/** @jest-environment node */

const mockVerify = jest.fn();
const mockInsert = jest.fn();
const mockDisputes = jest.fn();
const mockRange = jest.fn();
const mockProfiles = jest.fn();

jest.mock("@/lib/security/cron-auth", () => ({
  verifyCronRequest: (request: unknown) => mockVerify(request),
}));
jest.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: (table: string) => {
      if (table === "notifications") return { insert: (row: unknown) => mockInsert(row) };
      if (table === "profiles") {
        return { select: () => ({ eq: () => mockProfiles() }) };
      }
      let status = "";
      const query = {
        select: () => query,
        eq: (_column: string, value: string) => {
          status = value;
          return query;
        },
        lt: () => query,
        gt: (column: string, value: string) => {
          mockRange(status, column, value);
          return mockDisputes(status);
        },
      };
      return query;
    },
  }),
}));

import { GET } from "../route";

const run = () => GET(new Request("http://localhost/api/cron/send-reminders"));
const draft = { id: "d1", user_id: "u1", bureau: "experian", item_type: "late" };

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://localhost";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test";
  jest.spyOn(console, "error").mockImplementation(() => {});
  mockVerify.mockReturnValue(true);
  mockInsert.mockResolvedValue({ error: null });
  mockProfiles.mockResolvedValue({ data: [], error: null });
  mockDisputes.mockImplementation(async (status: string) => ({
    data: status === "draft" ? [draft] : [],
    error: null,
  }));
});

afterEach(() => jest.useRealTimers());

describe("GET /api/cron/send-reminders", () => {
  it("refuses callers without the cron secret", async () => {
    mockVerify.mockReturnValue(false);
    expect((await run()).status).toBe(401);
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it("reminds about a draft once, on one day, and promises no score change", async () => {
    const body = await (await run()).json();
    expect(body.results.followUps).toBe(1);
    const [, column, from] = mockRange.mock.calls.find(([status]) => status === "draft")!;
    expect(column).toBe("created_at");
    expect(Date.now() - Date.parse(from)).toBeCloseTo(4 * 24 * 60 * 60 * 1000, -4);
    expect(mockInsert.mock.calls[0][0].message).not.toMatch(/improv/i);
  });

  it("does not count a reminder that was not stored", async () => {
    mockInsert.mockResolvedValue({ error: { message: "rejected" } });
    expect((await (await run()).json()).results.followUps).toBe(0);
  });

  it("reports a failed read", async () => {
    mockDisputes.mockResolvedValue({ data: null, error: { message: "down" } });
    expect((await run()).status).toBe(500);
  });

  it("reminds about a dispute sent a week ago", async () => {
    mockDisputes.mockImplementation(async (status: string) => ({
      data: status === "sent" ? [draft] : [],
      error: null,
    }));
    const { results } = await (await run()).json();
    expect(results).toEqual({ reminders: 1, followUps: 0, scoreUpdates: 0 });
    expect(mockInsert.mock.calls[0][0]).toMatchObject({
      user_id: "u1",
      type: "dispute_reminder",
    });

    mockInsert.mockResolvedValue({ error: { message: "rejected" } });
    expect((await (await run()).json()).results.reminders).toBe(0);
  });

  it("reports a failed read of the drafts", async () => {
    mockDisputes.mockImplementation(async (status: string) => ({
      data: null,
      error: status === "draft" ? { message: "down" } : null,
    }));
    expect((await run()).status).toBe(500);
  });

  describe("score reminders", () => {
    const on = (date: string) =>
      jest.useFakeTimers({ now: new Date(date), doNotFake: ["nextTick", "setImmediate"] });

    beforeEach(() => {
      mockDisputes.mockResolvedValue({ data: [], error: null });
      mockProfiles.mockResolvedValue({ data: [{ id: "u9" }], error: null });
    });

    it("go out on the first Monday of the month only", async () => {
      on("2026-12-14T12:00:00");
      expect((await (await run()).json()).results.scoreUpdates).toBe(0);
      expect(mockProfiles).not.toHaveBeenCalled();

      on("2026-12-07T12:00:00");
      expect((await (await run()).json()).results.scoreUpdates).toBe(1);
      expect(mockInsert).toHaveBeenCalledTimes(1);
      expect(mockInsert.mock.calls[0][0].user_id).toBe("u9");
    });

    it("count only stored ones, and report a failed read", async () => {
      on("2026-12-07T12:00:00");
      mockInsert.mockResolvedValue({ error: { message: "rejected" } });
      expect((await (await run()).json()).results.scoreUpdates).toBe(0);
      mockProfiles.mockResolvedValue({ data: null, error: { message: "down" } });
      expect((await run()).status).toBe(500);
    });
  });
});
