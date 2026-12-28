/**
 * What the money assistant is told, checked against a store that keeps rows.
 *
 * The engine used to cache a session's messages for three minutes and counted
 * an empty list as cached, so after opening a new chat the model never saw the
 * question. It also ran model-chosen "actions" whose failure lost the reply.
 */

import { FinancialChatEngine } from "../financial-chat-engine";
import { getServiceRoleClient } from "@/lib/supabase/service-role";

type Row = Record<string, unknown>;
interface Tables {
  [table: string]: Row[] | { error: string };
}

const mockComplete = jest.fn();
jest.mock("@/lib/supabase/service-role", () => ({
  getServiceRoleClient: jest.fn(),
}));
jest.mock("@/lib/model-router", () => ({
  getModelRouter: () => ({ complete: mockComplete, getModel: () => "model" }),
  TaskType: { FINANCIAL_ADVICE: "FINANCIAL_ADVICE" },
}));

const USER = "user-9f3c";
const SESSION = "session-1";
const QUESTION = "Should I pay off my car or save for a house?";

let tables: Tables;

/** Just enough of postgrest: insert, filter, newest first, limit. */
function query(table: string) {
  const source = tables[table] ?? [];
  const failure = Array.isArray(source) ? null : { message: source.error };
  let rows = Array.isArray(source) ? [...source] : [];
  const result = () =>
    failure ? { data: null, error: failure } : { data: rows, error: null };
  const one = () =>
    failure
      ? { data: null, error: failure }
      : { data: rows[0] ?? null, error: null };
  const chain = {
    select: () => chain,
    update: () => chain,
    insert: (row: Row) => {
      if (Array.isArray(source)) source.push(row);
      rows = [row];
      return chain;
    },
    eq: (column: string, value: unknown) => {
      rows = rows.filter((row) => row[column] === value);
      return chain;
    },
    order: () => {
      rows.reverse();
      return chain;
    },
    limit: (count: number) => {
      rows = rows.slice(0, count);
      return chain;
    },
    single: async () => one(),
    maybeSingle: async () => one(),
    then: (resolve: (value: unknown) => unknown) =>
      Promise.resolve(result()).then(resolve),
  };
  return chain;
}

const reply = (content: string | null) => ({
  choices: [{ message: { content } }],
});

function answer(intent: unknown, text: string | null) {
  mockComplete
    .mockResolvedValueOnce(reply(JSON.stringify(intent)))
    .mockResolvedValueOnce(reply(text));
}

/** The user-role text of the last model call, which writes the reply. */
function sentForReply(): string {
  const messages = mockComplete.mock.calls.at(-1)?.[1] as Array<{
    role: string;
    content: string;
  }>;
  return messages.find((m) => m.role === "user")?.content ?? "";
}

function contextSent(): Record<string, unknown> {
  const text = sentForReply();
  return JSON.parse(text.slice(text.indexOf("about this user:\n") + 17));
}

const question = { type: "question", confidence: 0.8, entities: [] };

describe("FinancialChatEngine conversation", () => {
  let engine: FinancialChatEngine;

  beforeEach(() => {
    mockComplete.mockReset();
    tables = {
      chat_sessions: [{ id: SESSION, user_id: USER }],
      chat_messages: [],
    };
    (getServiceRoleClient as jest.Mock).mockReturnValue({ from: query });
    engine = new FinancialChatEngine();
  });

  it("gives the model the question, even right after an empty chat was opened", async () => {
    expect(await engine.getSessionHistory(SESSION)).toEqual([]);
    answer(question, "It depends on the rates.");

    await engine.sendMessage(SESSION, QUESTION);

    expect(sentForReply()).toContain(QUESTION);
  });

  it("shows a new message and its reply on the next read", async () => {
    await engine.getSessionHistory(SESSION);
    answer(question, "It depends on the rates.");

    await engine.sendMessage(SESSION, QUESTION);

    const history = await engine.getSessionHistory(SESSION);
    expect(history.map((m) => m.content)).toEqual([
      QUESTION,
      "It depends on the rates.",
    ]);
  });

  it("sends the latest earlier messages, and the question only once", async () => {
    tables.chat_messages = Array.from({ length: 30 }, (_, i) => ({
      id: `m-${i}`,
      session_id: SESSION,
      role: "user",
      content: `earlier #${i}.`,
      timestamp: "2026-08-17T10:00:00Z",
    }));
    answer(question, "Sure.");

    await engine.sendMessage(SESSION, QUESTION);

    const sent = sentForReply();
    expect(sent).toContain("earlier #29.");
    expect(sent).toContain("earlier #20.");
    expect(sent).not.toContain("earlier #19.");
    expect(sent.split(QUESTION)).toHaveLength(2);
  });

  it("keeps the reply when the model names an action or an odd confidence", async () => {
    answer(
      { type: "make_me_rich", confidence: 95, action: "launch_rocket" },
      "Here is how to compare them.",
    );

    const response = await engine.sendMessage(SESSION, QUESTION);

    expect(response.message).toBe("Here is how to compare them.");
    expect(response.intent).toEqual({
      type: "question",
      confidence: 0.5,
      entities: [],
    });
    const history = await engine.getSessionHistory(SESSION);
    expect(history.at(-1)?.content).toBe("Here is how to compare them.");
  });

  it.each([
    ["is empty", () => mockComplete.mockResolvedValueOnce(reply("  "))],
    ["fails", () => mockComplete.mockRejectedValueOnce(new Error("down"))],
  ])("says it could not answer when the reply %s", async (_name, arrange) => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    mockComplete.mockResolvedValueOnce(reply(JSON.stringify(question)));
    arrange();

    const response = await engine.sendMessage(SESSION, QUESTION);

    expect(response.message).toMatch(/couldn't answer that just now/i);
  });

  it("does not send the user's id", async () => {
    answer(question, "Sure.");
    await engine.sendMessage(SESSION, QUESTION);
    expect(JSON.stringify(mockComplete.mock.calls)).not.toContain(USER);
  });

  it("tells unknown apart from none", async () => {
    tables.investment_holdings = { error: "timeout" };
    tables.financial_goals = [];
    tables.profiles = { error: "timeout" };
    answer(question, "Sure.");

    await engine.sendMessage(SESSION, QUESTION);

    expect(contextSent()).toEqual({
      investments: null,
      goals: [],
      preferences: null,
      tradingLimits: null,
    });
  });

  it("reports goals, preferences and limits as they are stored", async () => {
    tables.financial_goals = [
      {
        user_id: USER,
        name: "House",
        type: "home",
        status: "active",
        target_amount: 40000,
        current_amount: 1500,
        target_date: null,
      },
    ];
    tables.profiles = [{ id: USER, preferences: { tone: "short" } }];
    tables.user_risk_settings = [
      { user_id: USER, settings: { maxDailyLoss: 100 } },
    ];
    answer(question, "Sure.");

    await engine.sendMessage(SESSION, QUESTION);

    expect(contextSent()).toMatchObject({
      goals: [{ name: "House", currentAmount: 1500, targetDate: null }],
      preferences: { tone: "short" },
      tradingLimits: { maxDailyLoss: 100 },
    });
  });

  it("totals priced holdings only and gives no daily or yearly return", async () => {
    const holding = (over: Row) => ({
      user_id: USER,
      quantity: 10,
      average_cost: 100,
      current_value: 1000,
      asset_type: "stock",
      ...over,
    });
    tables.investment_holdings = [
      holding({ symbol: "VTI", current_value: 1500 }),
      holding({ symbol: "BND", asset_type: "bond", current_value: 1000 }),
      holding({ symbol: "BTC", asset_type: "crypto", current_value: 1500 }),
      holding({ symbol: "CASH", asset_type: "cash", current_value: 1000 }),
      holding({ symbol: "NEW", asset_type: null, current_value: null }),
    ];
    answer(question, "Sure.");

    await engine.sendMessage(SESSION, QUESTION);

    const { investments } = contextSent() as {
      investments: { holdings: Row[] };
    };
    expect(investments).toMatchObject({
      totalValue: 5000,
      unpricedHoldings: 1,
      returnSincePurchasePercent: 25,
      allocation: { stocks: 30, bonds: 20, crypto: 30, cash: 20 },
    });
    expect(investments.holdings.at(-1)).toEqual({
      symbol: "NEW",
      quantity: 10,
      currentValue: null,
      gainLoss: null,
    });
    expect(investments).not.toHaveProperty("performance");
  });

  it("gives no return or split when nothing is priced", async () => {
    tables.investment_holdings = [];
    answer(question, "Sure.");
    await engine.sendMessage(SESSION, QUESTION);
    expect(contextSent().investments).toMatchObject({
      returnSincePurchasePercent: null,
      allocation: null,
    });
  });
});
