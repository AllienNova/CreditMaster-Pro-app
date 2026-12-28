import {
  InsufficientHoldingsError,
  InsufficientPriceDataError,
} from "@/lib/investments/portfolio-analytics-errors";
import { analyticsErrorResponse } from "../error-response";

let logged: jest.SpyInstance;
beforeEach(() => {
  logged = jest.spyOn(console, "error").mockImplementation(() => undefined);
});

it.each([
  ["too few holdings", new InsufficientHoldingsError("p1", 2, 1, "correlation analysis"), 422, "insufficient_holdings"],
  ["missing prices", new InsufficientPriceDataError("No prices yet."), 422, "insufficient_prices"],
  ["an unknown portfolio", new Error("Portfolio p1 not found"), 404, undefined],
  ["an empty portfolio", new Error("Portfolio p1 has no holdings"), 404, undefined],
])("answers %s as the account's state, not a fault", async (_name, error, status, reason) => {
  const response = analyticsErrorResponse(error, "Failed");
  expect(response.status).toBe(status);
  expect((await response.json()).reason).toBe(reason);
  expect(logged).not.toHaveBeenCalled();
});

it("hides the detail of an unexpected failure and logs it", async () => {
  const error = new Error("connection to db-7 refused");
  const response = analyticsErrorResponse(error, "Failed to calculate risk metrics");
  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: "Failed to calculate risk metrics" });
  expect(logged).toHaveBeenCalledWith("Failed to calculate risk metrics:", error);
});
