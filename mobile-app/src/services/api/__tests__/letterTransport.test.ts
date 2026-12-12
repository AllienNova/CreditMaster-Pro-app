/**
 * A paid letter request reaches the server once (ADR-0019, ADR-0020).
 *
 * The client retries an ordinary request when the server fails, the
 * connection drops or the answer does not come back in time. The server
 * writes an AI or strategy letter, and charges for it, before it answers, so
 * a retry after any of those could pay for a second letter. A template letter
 * calls no model, costs nothing and files nothing, so it is retried like any
 * request. These run the real client against a stubbed fetch; the ordinary
 * request beside each case shows the stub is one the client would retry.
 *
 * Not covered: the offline queue. client.ts loads NetInfo with a dynamic
 * import, which throws under this jest config, so isOnline() answers online
 * in every test; slice S-queue fixes the import and tests the queue.
 */
import { api } from "../client";
import { disputeLetterApi } from "../disputes";

const fetchMock = jest.fn();

// A failure the client meets on every attempt.
const FAILURES: Record<string, () => void> = {
  "the server fails": () =>
    fetchMock.mockResolvedValue({
      ok: false,
      status: 503,
      json: () => Promise.resolve({ success: false, error: "Service unavailable" }),
    }),
  "the connection drops": () => fetchMock.mockRejectedValue(new TypeError("Network request failed")),
  "the answer does not come in time": () =>
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener("abort", () =>
            reject(Object.assign(new Error("Aborted"), { name: "AbortError" })),
          );
        }),
    ),
};

const PAID_LETTERS: [string, () => Promise<{ success: boolean }>][] = [
  [
    "an AI letter",
    () =>
      disputeLetterApi.writeAiLetter({
        bureau: "equifax",
        itemDescription: "Capital One, 30 days late",
        reason: "I paid on time",
      }),
  ],
  [
    "a strategy letter",
    () =>
      disputeLetterApi.writeStrategyLetter({
        strategyId: "debt_validation",
        variables: { COLLECTOR_NAME: "Acme Recovery", ORIGINAL_CREDITOR: "Chase", AMOUNT: "$450" },
        recipientAddress: "PO Box 1\nAustin, TX",
      }),
  ],
];

/** Runs the client's timers (timeouts, retry delays) until the request ends. */
async function settled<T>(request: Promise<T>): Promise<T> {
  let done = false;
  const result = request.finally(() => {
    done = true;
  });
  for (let step = 0; step < 1000 && !done; step++) {
    await jest.advanceTimersByTimeAsync(1000);
  }
  return result;
}

beforeEach(() => {
  jest.useFakeTimers();
  global.fetch = fetchMock as unknown as typeof fetch;
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  jest.useRealTimers();
});

describe.each(Object.keys(FAILURES))("when %s", (failure) => {
  beforeEach(() => FAILURES[failure]());

  it("the client tries an ordinary request again", async () => {
    const response = await settled(api.post("/ordinary", {}));

    expect(response.success).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it.each(PAID_LETTERS)("it sends %s once", async (_letter, write) => {
    const response = await settled(write());

    expect(response.success).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/disputes\/generate$/);
  });
});
