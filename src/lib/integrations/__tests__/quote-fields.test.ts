import { AlphaVantageClient } from "../alpha-vantage";
import { PolygonClient } from "../polygon";

const DAY_MS = 24 * 60 * 60 * 1000;
const LATEST = Date.UTC(2026, 11, 23);

const latestBar = { o: 100, h: 112, l: 99, c: 110, v: 5000, t: LATEST };
const priorBar = { o: 90, h: 106, l: 89, c: 105, v: 7000, t: LATEST - DAY_MS };

function respondWith(body: unknown): jest.SpyInstance {
  return jest
    .spyOn(global, "fetch")
    .mockResolvedValue({ ok: true, json: async () => body } as Response);
}

afterEach(() => jest.restoreAllMocks());

describe("PolygonClient.getQuote", () => {
  it("measures change from the previous day's close, not today's open", async () => {
    respondWith({ results: [latestBar, priorBar] });

    const quote = await new PolygonClient("k").getQuote("AAPL");

    expect(quote).toMatchObject({
      price: 110,
      open: 100,
      volume: 5000,
      previousClose: 105,
      change: 5,
    });
    expect(quote.changePercent).toBeCloseTo((5 / 105) * 100);
    expect(quote.timestamp).toEqual(new Date(LATEST));
  });

  it("asks for daily bars, newest first, in one request", async () => {
    const fetchSpy = respondWith({ results: [latestBar, priorBar] });

    await new PolygonClient("k").getQuote("AAPL");

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const url = new URL(fetchSpy.mock.calls[0][0] as string);
    expect(url.pathname).toMatch(
      /^\/v2\/aggs\/ticker\/AAPL\/range\/1\/day\/\d{4}-\d{2}-\d{2}\/\d{4}-\d{2}-\d{2}$/,
    );
    expect(url.searchParams.get("sort")).toBe("desc");
  });

  it("leaves average volume and the 52-week range empty", async () => {
    respondWith({ results: [latestBar, priorBar] });

    const quote = await new PolygonClient("k").getQuote("AAPL");

    expect(quote.avgVolume).toBeNull();
    expect(quote.week52High).toBeNull();
    expect(quote.week52Low).toBeNull();
  });

  it.each([
    ["no bars", []],
    ["one bar, so no previous close", [latestBar]],
  ])("refuses to quote with %s", async (_case, results) => {
    respondWith({ results });

    await expect(new PolygonClient("k").getQuote("NEW")).rejects.toMatchObject({
      code: "NO_DATA",
    });
  });
});

describe("AlphaVantageClient.getQuote", () => {
  it("keeps reported fields and leaves the ones it never received empty", async () => {
    respondWith({
      "Global Quote": {
        "02. open": "100",
        "03. high": "112",
        "04. low": "99",
        "05. price": "110",
        "06. volume": "5000",
        "07. latest trading day": "2026-12-23",
        "08. previous close": "105",
        "09. change": "5",
        "10. change percent": "4.7619%",
      },
    });

    const quote = await new AlphaVantageClient("k").getQuote("AAPL");

    expect(quote).toMatchObject({
      price: 110,
      previousClose: 105,
      change: 5,
      avgVolume: null,
      week52High: null,
      week52Low: null,
    });
  });
});
