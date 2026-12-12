/** @jest-environment node */
import { plaidErrorCode, plaidLogFields } from "../plaid-error";

const SECRET = "plaid-secret-value-123";
const TOKEN = "access-sandbox-token-456";

/** The shape the axios-based Plaid SDK throws: secrets ride on config and request. */
function sdkError(): Error {
  const error = new Error("Request failed with status code 400") as Error & Record<string, unknown>;
  error.name = "AxiosError";
  error.config = {
    headers: { "PLAID-CLIENT-ID": "client-id-789", "PLAID-SECRET": SECRET },
    data: JSON.stringify({ access_token: TOKEN }),
  };
  error.request = { _header: `POST /accounts/get\r\nPLAID-SECRET: ${SECRET}` };
  error.response = {
    status: 400,
    headers: { "content-type": "application/json" },
    config: { headers: { "PLAID-SECRET": SECRET } },
    data: {
      error_code: "ITEM_LOGIN_REQUIRED",
      error_type: "ITEM_ERROR",
      request_id: "req-abc",
      error_message: "the login details of this item have changed",
    },
  };
  return error;
}

describe("plaidLogFields", () => {
  it("keeps Plaid's identifiers and the status", () => {
    expect(plaidLogFields(sdkError())).toEqual({
      error_code: "ITEM_LOGIN_REQUIRED",
      error_type: "ITEM_ERROR",
      request_id: "req-abc",
      status: 400,
      name: "AxiosError",
      message: "Request failed with status code 400",
    });
  });

  it("drops headers, request bodies and tokens", () => {
    const logged = JSON.stringify(plaidLogFields(sdkError()));
    expect(logged).not.toContain(SECRET);
    expect(logged).not.toContain(TOKEN);
    expect(logged).not.toContain("client-id-789");
    expect(logged).not.toMatch(/headers|config|access_token/i);
  });

  it("answers nulls for a transport failure or a non-error", () => {
    expect(plaidLogFields(new Error("socket hang up"))).toMatchObject({
      error_code: null, error_type: null, request_id: null, status: null, message: "socket hang up",
    });
    expect(plaidLogFields("boom")).toEqual({
      error_code: null, error_type: null, request_id: null, status: null, name: null, message: null,
    });
    expect(plaidLogFields(null).status).toBeNull();
  });
});

describe("plaidErrorCode", () => {
  it("reads error_code from the response body", () => {
    expect(plaidErrorCode(sdkError())).toBe("ITEM_LOGIN_REQUIRED");
  });
  it("is null without a response", () => {
    expect(plaidErrorCode(new Error("ECONNRESET"))).toBeNull();
    expect(plaidErrorCode({ response: { data: { error_code: 7 } } })).toBeNull();
  });
});
