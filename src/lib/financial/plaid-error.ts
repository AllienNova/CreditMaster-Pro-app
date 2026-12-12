/**
 * What may be logged about an error from a Plaid call (R-PLD-02a, G-009).
 *
 * The Plaid SDK is axios-based. A thrown AxiosError carries `config.headers`
 * (PLAID-CLIENT-ID, PLAID-SECRET) and `config.data` (the request body, with the
 * access_token), and `request`/`response` objects that repeat them. Logging the
 * error object prints all of that. Only Plaid's own error identifiers, the HTTP
 * status and the error's name and message leave this function.
 */

export interface PlaidLogFields {
  error_code: string | null;
  error_type: string | null;
  request_id: string | null;
  status: number | null;
  name: string | null;
  message: string | null;
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
}

function str(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function plaidBody(error: unknown): Record<string, unknown> | null {
  return record(record(record(error)?.response)?.data);
}

/**
 * Plaid's error_code from a thrown SDK error, or null for a transport failure
 * (no response at all), which must never be mistaken for a Plaid answer.
 */
export function plaidErrorCode(error: unknown): string | null {
  return str(plaidBody(error)?.error_code);
}

export function plaidLogFields(error: unknown): PlaidLogFields {
  const body = plaidBody(error);
  const status = record(record(error)?.response)?.status;
  return {
    error_code: str(body?.error_code),
    error_type: str(body?.error_type),
    request_id: str(body?.request_id),
    status: typeof status === "number" ? status : null,
    name: error instanceof Error ? error.name : null,
    message: error instanceof Error ? error.message : null,
  };
}
