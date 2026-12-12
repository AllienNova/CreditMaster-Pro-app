/**
 * Credit Bureau Service — Integration Tests
 *
 * Tests for CreditBureauService: credential management, initialization,
 * credit report retrieval, dispute submission, and credit analysis.
 *
 * All external HTTP calls and Supabase interactions are mocked.
 */

// ---------------------------------------------------------------------------
// Mocks — must be declared before importing the module under test
// ---------------------------------------------------------------------------

// Chainable Supabase mock — define inside factory to avoid TDZ with jest.mock hoisting
jest.mock("@/lib/supabase/service-role", () => {
  // Default resolution for non-.single() query chains (thenable)
  let defaultResolution: { data: unknown; error: unknown } = { data: [], error: null };

  const mock: Record<string, any> = {
    from: jest.fn(),
    select: jest.fn(),
    insert: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    upsert: jest.fn(),
    eq: jest.fn(),
    single: jest.fn(),
    order: jest.fn(),
    gte: jest.fn(),
    lte: jest.fn(),
    limit: jest.fn(),
    // Make the mock thenable so `await supabase.from(...).select(...)...` resolves
    then: jest.fn((resolve: (v: unknown) => void) => resolve(defaultResolution)),
    // Allow tests to override what the chain resolves to
    __setDefaultResolution(val: { data: unknown; error: unknown }) {
      defaultResolution = val;
      mock.then.mockImplementation((resolve: (v: unknown) => void) => resolve(val));
    },
  };

  mock.from.mockReturnValue(mock);
  mock.select.mockReturnValue(mock);
  mock.insert.mockReturnValue(mock);
  mock.update.mockReturnValue(mock);
  mock.delete.mockReturnValue(mock);
  mock.upsert.mockReturnValue(mock);
  mock.eq.mockReturnValue(mock);
  mock.order.mockReturnValue(mock);
  mock.gte.mockReturnValue(mock);
  mock.lte.mockReturnValue(mock);
  mock.limit.mockReturnValue(mock);
  mock.single.mockResolvedValue({
    data: {
      id: "user-1",
      first_name: "Jane",
      last_name: "Doe",
      ssn: "123-45-6789",
      date_of_birth: "1990-01-15",
      address_line1: "123 Main St",
      city: "Springfield",
      state: "IL",
      zip_code: "62704",
    },
    error: null,
  });

  return { getServiceRoleClient: () => mock };
});

import { getServiceRoleClient } from "@/lib/supabase/service-role";
const mockSupabase = getServiceRoleClient() as any;

// R-CR-01 gates: each test states the flag and consent it is about. The
// top-level beforeEach turns both on so pre-existing tests exercise the pull.
const mockFlag = jest.fn();
jest.mock("@/lib/flags", () => ({ isFlagEnabledFailClosed: (...a: unknown[]) => mockFlag(...a) }));
const mockConsume = jest.fn();
jest.mock("@/lib/credit-bureau/pull-consent", () => ({ consumePullConsent: (...a: unknown[]) => mockConsume(...a) }));

// Mock the individual bureau clients
jest.mock("@/lib/credit-bureau/experian-client", () => {
  return {
    ExperianClient: jest.fn().mockImplementation(() => ({
      getCreditReport: jest.fn(),
      submitDispute: jest.fn(),
    })),
  };
});

jest.mock("@/lib/credit-bureau/equifax-client", () => {
  return {
    EquifaxClient: jest.fn().mockImplementation(() => ({
      getCreditReport: jest.fn(),
      submitDispute: jest.fn(),
    })),
  };
});

jest.mock("@/lib/credit-bureau/transunion-client", () => {
  return {
    TransUnionClient: jest.fn().mockImplementation(() => ({
      getCreditReport: jest.fn(),
      submitDispute: jest.fn(),
    })),
  };
});

// ---------------------------------------------------------------------------
// Imports (after mocks)
// ---------------------------------------------------------------------------

import { CreditBureauService, maskApiKey } from "../credit-bureau-service";
import { ExperianClient } from "../experian-client";
import { EquifaxClient } from "../equifax-client";
import { TransUnionClient } from "../transunion-client";
import type {
  Bureau,
  BureauConfig,
  SingleBureauCredential,
  CreditReport,
  BureauResponse,
} from "../types";

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

const BUREAUS: readonly Bureau[] = [
  "experian",
  "equifax",
  "transunion",
] as const;

function makeSandboxConfig(): BureauConfig {
  return {
    experian: {
      apiKey: "exp-key-abc123def456",
      apiSecret: "exp-secret-xyz",
      clientId: "exp-client-id",
      baseUrl: "https://sandbox-us-api.experian.com",
      environment: "sandbox",
    },
    equifax: {
      apiKey: "eqf-key-abc123def456",
      apiSecret: "eqf-secret-xyz",
      clientId: "eqf-client-id",
      baseUrl: "https://api.sandbox.equifax.com",
      environment: "sandbox",
    },
    transunion: {
      apiKey: "tu-key-abc123def456",
      apiSecret: "tu-secret-xyz",
      clientId: "tu-client-id",
      baseUrl: "https://netaccess-test.transunion.com",
      environment: "sandbox",
    },
  };
}

function makeProductionConfig(): BureauConfig {
  return {
    experian: {
      apiKey: "exp-prod-key-abc123def456",
      apiSecret: "exp-prod-secret-xyz",
      clientId: "exp-prod-client-id",
      baseUrl: "https://us-api.experian.com",
      environment: "production",
    },
    equifax: {
      apiKey: "eqf-prod-key-abc123def456",
      apiSecret: "eqf-prod-secret-xyz",
      clientId: "eqf-prod-client-id",
      baseUrl: "https://api.equifax.com",
      environment: "production",
    },
    transunion: {
      apiKey: "tu-prod-key-abc123def456",
      apiSecret: "tu-prod-secret-xyz",
      clientId: "tu-prod-client-id",
      baseUrl: "https://netaccess.transunion.com",
      environment: "production",
    },
  };
}

function makeMockCreditReport(bureau: Bureau): CreditReport {
  return {
    id: `${bureau}_report_1`,
    user_id: "user-1",
    bureau,
    credit_score: 720,
    report_date: "2026-02-17T00:00:00.000Z",
    accounts: [
      {
        id: "acc-1",
        account_number: "****1234",
        account_type: "credit_card",
        creditor_name: "Test Bank",
        balance: 2500,
        credit_limit: 10000,
        payment_status: "current",
        opened_date: "2020-01-01",
        payment_history: [],
      },
    ],
    inquiries: [
      {
        id: "inq-1",
        inquiry_date: "2026-01-15",
        creditor_name: "Auto Dealer",
        inquiry_type: "hard",
      },
    ],
    public_records: [],
    raw_data: {},
    created_at: "2026-02-17T00:00:00.000Z",
  };
}

// ---------------------------------------------------------------------------
// Reset service state between tests
// ---------------------------------------------------------------------------

function resetServiceState(): void {
  CreditBureauService.flushCredentialCache();
  CreditBureauService.setCredentialCacheTtl(5 * 60 * 1000);
  // Reset the static initialized flag by calling initializeFromConfig with fresh config
  // This also resets the clients
}

// =========================================================================
// Tests
// =========================================================================

describe("CreditBureauService", () => {
  beforeEach(() => {
    mockFlag.mockResolvedValue(true);
    mockConsume.mockResolvedValue({ consentId: "consent-1", purpose: "consumer_report_review" });
    resetServiceState();
    // Clear environment variables
    delete process.env.BUREAU_API_ENVIRONMENT;
    delete process.env.EXPERIAN_API_KEY;
    delete process.env.EXPERIAN_API_SECRET;
    delete process.env.EXPERIAN_CLIENT_ID;
    delete process.env.EXPERIAN_BASE_URL;
    delete process.env.EQUIFAX_API_KEY;
    delete process.env.EQUIFAX_API_SECRET;
    delete process.env.EQUIFAX_CLIENT_ID;
    delete process.env.EQUIFAX_BASE_URL;
    delete process.env.TRANSUNION_API_KEY;
    delete process.env.TRANSUNION_API_SECRET;
    delete process.env.TRANSUNION_CLIENT_ID;
    delete process.env.TRANSUNION_BASE_URL;

    // Re-assign global.fetch as a jest.fn() since resetMocks: true in jest config
    // clears the mock set up in setupTests.ts
    global.fetch = jest.fn();

    // Re-wire the Supabase chainable mock — resetMocks clears all mockReturnValue/mockResolvedValue
    const queryMock = mockSupabase as Record<string, jest.Mock>;
    queryMock.from.mockReturnValue(mockSupabase);
    queryMock.select.mockReturnValue(mockSupabase);
    queryMock.insert.mockReturnValue(mockSupabase);
    queryMock.update.mockReturnValue(mockSupabase);
    queryMock.delete.mockReturnValue(mockSupabase);
    queryMock.upsert.mockReturnValue(mockSupabase);
    queryMock.eq.mockReturnValue(mockSupabase);
    queryMock.order.mockReturnValue(mockSupabase);
    queryMock.gte.mockReturnValue(mockSupabase);
    queryMock.lte.mockReturnValue(mockSupabase);
    queryMock.limit.mockReturnValue(mockSupabase);
    // Re-wire thenable so await on non-.single() chains resolves
    queryMock.then.mockImplementation(
      (resolve: (v: unknown) => void) => resolve({ data: [], error: null }),
    );
    queryMock.single.mockResolvedValue({
      data: {
        id: "user-1",
        first_name: "Jane",
        last_name: "Doe",
        ssn: "123-45-6789",
        date_of_birth: "1990-01-15",
        address_line1: "123 Main St",
        city: "Springfield",
        state: "IL",
        zip_code: "62704",
      },
      error: null,
    });

    // Re-wire bureau client mock constructors — resetMocks clears mockImplementation
    (ExperianClient as jest.Mock).mockImplementation(() => ({
      getCreditReport: jest.fn(),
      submitDispute: jest.fn(),
    }));
    (EquifaxClient as jest.Mock).mockImplementation(() => ({
      getCreditReport: jest.fn(),
      submitDispute: jest.fn(),
    }));
    (TransUnionClient as jest.Mock).mockImplementation(() => ({
      getCreditReport: jest.fn(),
      submitDispute: jest.fn(),
    }));
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // -----------------------------------------------------------------------
  // maskApiKey utility
  // -----------------------------------------------------------------------

  describe("maskApiKey", () => {
    it("should mask keys longer than 12 characters showing first and last 4", () => {
      const result = maskApiKey("abcdefghijklmnop");
      expect(result).toBe("abcd********mnop");
    });

    it("should fully mask keys shorter than 12 characters", () => {
      const result = maskApiKey("short");
      expect(result).toBe("*****");
    });

    it('should return "(empty)" for empty strings', () => {
      const result = maskApiKey("");
      expect(result).toBe("(empty)");
    });

    it("should mask exactly 12-character keys showing first and last 4", () => {
      // 12 chars: "abcdefghijkl" -> "abcd****ijkl"
      const result = maskApiKey("abcdefghijkl");
      expect(result).toBe("abcd****ijkl");
    });
  });

  // -----------------------------------------------------------------------
  // Credential management
  // -----------------------------------------------------------------------

  describe("getBureauCredentials", () => {
    it("should read credentials from environment variables", () => {
      process.env.EXPERIAN_API_KEY = "test-exp-key-123456";
      process.env.EXPERIAN_API_SECRET = "test-exp-secret";
      process.env.EXPERIAN_CLIENT_ID = "test-exp-client";

      const cred = CreditBureauService.getBureauCredentials("experian");
      expect(cred.apiKey).toBe("test-exp-key-123456");
      expect(cred.apiSecret).toBe("test-exp-secret");
      expect(cred.clientId).toBe("test-exp-client");
    });

    it("should default to sandbox environment when BUREAU_API_ENVIRONMENT is not set", () => {
      const cred = CreditBureauService.getBureauCredentials("experian");
      expect(cred.environment).toBe("sandbox");
      expect(cred.baseUrl).toBe("https://sandbox-us-api.experian.com");
    });

    it('should use production environment when BUREAU_API_ENVIRONMENT is "production"', () => {
      process.env.BUREAU_API_ENVIRONMENT = "production";
      CreditBureauService.flushCredentialCache();

      const cred = CreditBureauService.getBureauCredentials("experian");
      expect(cred.environment).toBe("production");
      expect(cred.baseUrl).toBe("https://us-api.experian.com");
    });

    it("should return cached credential within TTL", () => {
      process.env.EXPERIAN_API_KEY = "first-key";
      const first = CreditBureauService.getBureauCredentials("experian");
      expect(first.apiKey).toBe("first-key");

      // Change env var — should still get cached value
      process.env.EXPERIAN_API_KEY = "second-key";
      const second = CreditBureauService.getBureauCredentials("experian");
      expect(second.apiKey).toBe("first-key");
    });

    it("should refresh credential after cache expires", () => {
      CreditBureauService.setCredentialCacheTtl(0); // Expire immediately
      process.env.EXPERIAN_API_KEY = "first-key";
      CreditBureauService.getBureauCredentials("experian");

      process.env.EXPERIAN_API_KEY = "second-key";
      const result = CreditBureauService.getBureauCredentials("experian");
      expect(result.apiKey).toBe("second-key");
    });

    it("should return empty strings when env vars are not set", () => {
      const cred = CreditBureauService.getBureauCredentials("equifax");
      expect(cred.apiKey).toBe("");
      expect(cred.apiSecret).toBe("");
      expect(cred.clientId).toBe("");
    });

    it("should use correct default base URLs for each bureau in sandbox", () => {
      const exp = CreditBureauService.getBureauCredentials("experian");
      const eqf = CreditBureauService.getBureauCredentials("equifax");
      const tu = CreditBureauService.getBureauCredentials("transunion");

      expect(exp.baseUrl).toBe("https://sandbox-us-api.experian.com");
      expect(eqf.baseUrl).toBe("https://api.sandbox.equifax.com");
      expect(tu.baseUrl).toBe("https://netaccess-test.transunion.com");
    });

    it("should allow overriding base URL via environment variable", () => {
      process.env.EXPERIAN_BASE_URL = "https://custom-api.example.com";
      const cred = CreditBureauService.getBureauCredentials("experian");
      expect(cred.baseUrl).toBe("https://custom-api.example.com");
    });
  });

  // -----------------------------------------------------------------------
  // Credential validation
  // -----------------------------------------------------------------------

  describe("validateCredentials", () => {
    it("should return invalid when both apiKey and apiSecret are empty", async () => {
      // No env vars set — both default to empty string
      const result = await CreditBureauService.validateCredentials("experian");
      expect(result.valid).toBe(false);
      expect(result.latencyMs).toBe(0);
      expect(result.error).toContain("No API credentials configured");
    });

    it("should return valid when Experian token endpoint responds 200", async () => {
      process.env.EXPERIAN_API_KEY = "test-key";
      process.env.EXPERIAN_API_SECRET = "test-secret";
      process.env.EXPERIAN_CLIENT_ID = "test-client";
      CreditBureauService.flushCredentialCache();

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ access_token: "tok", expires_in: 3600 }),
      });

      const result = await CreditBureauService.validateCredentials("experian");
      expect(result.valid).toBe(true);
      expect(result.bureau).toBe("experian");
      expect(result.error).toBeNull();
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    });

    it("should return invalid when Experian token endpoint responds 401", async () => {
      process.env.EXPERIAN_API_KEY = "bad-key";
      process.env.EXPERIAN_API_SECRET = "bad-secret";
      CreditBureauService.flushCredentialCache();

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: false,
        status: 401,
      });

      const result = await CreditBureauService.validateCredentials("experian");
      expect(result.valid).toBe(false);
      expect(result.error).toContain("Experian token endpoint returned 401");
    });

    it("should return valid when Equifax health endpoint responds 200", async () => {
      process.env.EQUIFAX_API_KEY = "eqf-key";
      process.env.EQUIFAX_API_SECRET = "eqf-secret";
      CreditBureauService.flushCredentialCache();

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        status: 200,
      });

      const result = await CreditBureauService.validateCredentials("equifax");
      expect(result.valid).toBe(true);
      expect(result.bureau).toBe("equifax");
    });

    // Was "should accept 404 from Equifax health endpoint as valid (sandbox)",
    // asserting that a 404 proved the credentials good on the reasoning that
    // "the endpoint may not exist in sandbox, but auth was checked". The
    // response cannot support that: gateways routinely route before they
    // authenticate, so a 404 is equally consistent with credentials nobody
    // looked at — and `valid: true` is what the UI shows as a connected bureau.
    it.each([404, 401, 403, 500])(
      "treats HTTP %i from the Equifax health endpoint as a failed check",
      async (status) => {
        process.env.EQUIFAX_API_KEY = "eqf-key";
        process.env.EQUIFAX_API_SECRET = "eqf-secret";
        CreditBureauService.flushCredentialCache();

        (global.fetch as jest.Mock).mockResolvedValueOnce({
          ok: false,
          status,
        });

        const result = await CreditBureauService.validateCredentials("equifax");
        expect(result.valid).toBe(false);
      },
    );

    it("treats a 404 from the TransUnion health endpoint as a failed check", async () => {
      process.env.TRANSUNION_API_KEY = "tu-key";
      process.env.TRANSUNION_API_SECRET = "tu-secret";
      CreditBureauService.flushCredentialCache();

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: false,
        status: 404,
      });

      const result =
        await CreditBureauService.validateCredentials("transunion");
      expect(result.valid).toBe(false);
    });

    it("should return valid when TransUnion health endpoint responds 200", async () => {
      process.env.TRANSUNION_API_KEY = "tu-key";
      process.env.TRANSUNION_API_SECRET = "tu-secret";
      CreditBureauService.flushCredentialCache();

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        status: 200,
      });

      const result =
        await CreditBureauService.validateCredentials("transunion");
      expect(result.valid).toBe(true);
      expect(result.bureau).toBe("transunion");
    });

    it("should handle fetch error (network failure) gracefully", async () => {
      process.env.EXPERIAN_API_KEY = "some-key";
      process.env.EXPERIAN_API_SECRET = "some-secret";
      CreditBureauService.flushCredentialCache();

      (global.fetch as jest.Mock).mockRejectedValueOnce(
        new Error("connect ECONNREFUSED"),
      );

      const result = await CreditBureauService.validateCredentials("experian");
      expect(result.valid).toBe(false);
      expect(result.error).toContain("connect ECONNREFUSED");
    });

    it("should include checkedAt timestamp in ISO-8601 format", async () => {
      const result = await CreditBureauService.validateCredentials("equifax");
      expect(result.checkedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    });
  });

  // -----------------------------------------------------------------------
  // validateAllCredentials
  // -----------------------------------------------------------------------

  describe("validateAllCredentials", () => {
    it("should validate all three bureaus in parallel", async () => {
      // All empty — all should fail fast
      const results = await CreditBureauService.validateAllCredentials();
      expect(results).toHaveLength(3);
      expect(results.map((r) => r.bureau).sort()).toEqual([
        "equifax",
        "experian",
        "transunion",
      ]);
      results.forEach((r) => expect(r.valid).toBe(false));
    });
  });

  // -----------------------------------------------------------------------
  // getCredentialStatus
  // -----------------------------------------------------------------------

  describe("getCredentialStatus", () => {
    it("should return status for all three bureaus", () => {
      const statuses = CreditBureauService.getCredentialStatus();
      expect(statuses).toHaveLength(3);
      const names = statuses.map((s) => s.bureau);
      expect(names).toContain("experian");
      expect(names).toContain("equifax");
      expect(names).toContain("transunion");
    });

    it("should report configured=false when no env vars are set", () => {
      const statuses = CreditBureauService.getCredentialStatus();
      statuses.forEach((s) => {
        expect(s.configured).toBe(false);
      });
    });

    it("should report configured=true when apiKey is present", () => {
      process.env.EXPERIAN_API_KEY = "some-key";
      CreditBureauService.flushCredentialCache();

      const statuses = CreditBureauService.getCredentialStatus();
      const expStatus = statuses.find((s) => s.bureau === "experian");
      expect(expStatus?.configured).toBe(true);
    });

    it("should reflect validation state after validateCredentials is called", async () => {
      process.env.EQUIFAX_API_KEY = "eqf-key";
      process.env.EQUIFAX_API_SECRET = "eqf-secret";
      CreditBureauService.flushCredentialCache();

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        status: 200,
      });

      await CreditBureauService.validateCredentials("equifax");

      const statuses = CreditBureauService.getCredentialStatus();
      const eqf = statuses.find((s) => s.bureau === "equifax");
      expect(eqf?.valid).toBe(true);
      expect(eqf?.lastValidated).toBeTruthy();
      expect(eqf?.lastError).toBeNull();
    });
  });

  // -----------------------------------------------------------------------
  // rotateApiKey
  // -----------------------------------------------------------------------

  describe("rotateApiKey", () => {
    it("should update the cached credential with the new key", () => {
      const config = makeSandboxConfig();
      CreditBureauService.initializeFromConfig(config);

      CreditBureauService.rotateApiKey("experian", "new-rotated-key-123456");

      const cred = CreditBureauService.getBureauCredentials("experian");
      expect(cred.apiKey).toBe("new-rotated-key-123456");
    });

    it("should throw when new key is empty", () => {
      const config = makeSandboxConfig();
      CreditBureauService.initializeFromConfig(config);

      expect(() => CreditBureauService.rotateApiKey("experian", "")).toThrow(
        /new key is empty/,
      );
    });

    it("should throw when new key is whitespace-only", () => {
      const config = makeSandboxConfig();
      CreditBureauService.initializeFromConfig(config);

      expect(() => CreditBureauService.rotateApiKey("equifax", "   ")).toThrow(
        /new key is empty/,
      );
    });

    it("should reset validation state after rotation", async () => {
      const config = makeSandboxConfig();
      CreditBureauService.initializeFromConfig(config);

      // Simulate a successful validation first
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        status: 200,
      });
      await CreditBureauService.validateCredentials("experian");

      // Rotate key
      CreditBureauService.rotateApiKey("experian", "new-key-after-rotate");

      const statuses = CreditBureauService.getCredentialStatus();
      const exp = statuses.find((s) => s.bureau === "experian");
      expect(exp?.valid).toBe(false);
      expect(exp?.lastValidated).toBeNull();
    });

    it("should re-initialize the bureau client after rotation", () => {
      const config = makeSandboxConfig();
      CreditBureauService.initializeFromConfig(config);

      CreditBureauService.rotateApiKey("equifax", "new-eqf-key-12345678");

      // The EquifaxClient constructor should have been called again
      expect(EquifaxClient).toHaveBeenCalledTimes(2); // once in init, once in rotate
    });
  });

  // -----------------------------------------------------------------------
  // initializeFromConfig
  // -----------------------------------------------------------------------

  describe("initializeFromConfig", () => {
    it("should initialize all three bureau clients", () => {
      const config = makeSandboxConfig();
      CreditBureauService.initializeFromConfig(config);

      expect(ExperianClient).toHaveBeenCalledWith(
        "exp-client-id",
        "exp-secret-xyz",
        true, // sandbox
      );
      expect(EquifaxClient).toHaveBeenCalledWith(
        "eqf-key-abc123def456",
        "eqf-client-id",
        "sandbox",
      );
      expect(TransUnionClient).toHaveBeenCalledWith(
        "tu-client-id",
        "tu-key-abc123def456",
        "test", // sandbox maps to 'test'
      );
    });

    it("should pass production params when environment is production", () => {
      const config = makeProductionConfig();
      CreditBureauService.initializeFromConfig(config);

      expect(ExperianClient).toHaveBeenCalledWith(
        "exp-prod-client-id",
        "exp-prod-secret-xyz",
        false, // production
      );
      expect(TransUnionClient).toHaveBeenCalledWith(
        "tu-prod-client-id",
        "tu-prod-key-abc123def456",
        "production",
      );
    });

    it("should populate credential cache for all bureaus", () => {
      const config = makeSandboxConfig();
      CreditBureauService.initializeFromConfig(config);

      for (const bureau of BUREAUS) {
        const cred = CreditBureauService.getBureauCredentials(bureau);
        expect(cred.apiKey).toBe(config[bureau].apiKey);
      }
    });
  });

  // -----------------------------------------------------------------------
  // getCreditReport
  // -----------------------------------------------------------------------

  describe("getCreditReport", () => {
    beforeEach(() => {
      const config = makeSandboxConfig();
      CreditBureauService.initializeFromConfig(config);
    });

    describe("R-CR-01: flag and written instruction", () => {
      const experian = () => (ExperianClient as jest.Mock).mock.results.slice(-1)[0]?.value;

      it("refuses without asking the bureau while credit_bureau_pull is off", async () => {
        mockFlag.mockResolvedValue(false);
        const result = await CreditBureauService.getCreditReport("user-1", "experian");
        expect(result).toMatchObject({ success: false, refusal: "pulls_disabled" });
        expect(mockFlag).toHaveBeenCalledWith("credit_bureau_pull");
        expect(mockConsume).not.toHaveBeenCalled();
        expect(experian().getCreditReport).not.toHaveBeenCalled();
      });

      it("refuses without a written instruction for this pull", async () => {
        mockConsume.mockResolvedValue(null);
        const result = await CreditBureauService.getCreditReport("user-1", "experian", "monitoring");
        expect(result).toMatchObject({ success: false, refusal: "consent_required" });
        expect(mockConsume).toHaveBeenCalledWith("user-1", "experian", "monitoring");
        expect(experian().getCreditReport).not.toHaveBeenCalled();
      });

      it("fails when the consent store cannot answer, without pulling", async () => {
        mockConsume.mockRejectedValue(new Error("consume_credit_pull_consent failed: timeout"));
        const result = await CreditBureauService.getCreditReport("user-1", "experian");
        expect(result.success).toBe(false);
        expect(result.error).toContain("timeout");
        expect(experian().getCreditReport).not.toHaveBeenCalled();
      });

      it.each([
        ["full", "consumer_report_review"],
        ["monitoring", "credit_monitoring"],
        ["score_only", "credit_score_review"],
      ] as const)("sends the purpose from the consumed %s instruction, never a constant", async (type, purpose) => {
        mockConsume.mockResolvedValue({ consentId: `consent-${type}`, purpose });
        experian().getCreditReport.mockResolvedValueOnce({ success: false, error: "stop", bureau: "experian", timestamp: "t" });
        await CreditBureauService.getCreditReport("user-1", "experian", type);
        expect(experian().getCreditReport).toHaveBeenCalledWith(
          expect.objectContaining({ report_type: type, permissible_purpose: purpose, consent_id: `consent-${type}` }),
          expect.anything(),
        );
      });
    });

    it("should return a successful credit report for Experian", async () => {
      const mockReport = makeMockCreditReport("experian");
      const mockResponse: BureauResponse<CreditReport> = {
        success: true,
        data: mockReport,
        bureau: "experian",
        timestamp: new Date().toISOString(),
      };

      // Get the mocked client instance and configure it
      const clientInstance = (ExperianClient as jest.Mock).mock.results.slice(
        -1,
      )[0]?.value;
      if (clientInstance) {
        clientInstance.getCreditReport.mockResolvedValueOnce(mockResponse);
      }

      // Mock supabase insert for saving the report
      (mockSupabase.insert as jest.Mock).mockResolvedValueOnce({ error: null });

      const result = await CreditBureauService.getCreditReport(
        "user-1",
        "experian",
      );
      expect(result.success).toBe(true);
      expect(result.bureau).toBe("experian");
    });

    it("should return error response when bureau client is not initialized for unknown bureau", async () => {
      const result = await CreditBureauService.getCreditReport(
        "user-1",
        "unknown_bureau" as Bureau,
        "full",
      );
      expect(result.success).toBe(false);
      expect(result.error).toContain("Unknown bureau");
    });

    it("should return error when user profile is not found", async () => {
      // Override supabase single to return error
      (mockSupabase.single as jest.Mock).mockResolvedValueOnce({
        data: null,
        error: { message: "Not found" },
      });

      const result = await CreditBureauService.getCreditReport(
        "nonexistent-user",
        "experian",
        "full",
      );
      expect(result.success).toBe(false);
      expect(result.error).toContain("User profile not found");
    });
  });

  // -----------------------------------------------------------------------
  // getAllCreditReports
  // -----------------------------------------------------------------------

  describe("getAllCreditReports", () => {
    beforeEach(() => {
      const config = makeSandboxConfig();
      CreditBureauService.initializeFromConfig(config);
    });

    it("should return results for all three bureaus in parallel", async () => {
      // Mock all three clients to return success
      for (const bureau of BUREAUS) {
        const MockClass =
          bureau === "experian"
            ? ExperianClient
            : bureau === "equifax"
              ? EquifaxClient
              : TransUnionClient;
        const instance = (MockClass as jest.Mock).mock.results.slice(-1)[0]
          ?.value;
        if (instance) {
          instance.getCreditReport.mockResolvedValueOnce({
            success: true,
            data: makeMockCreditReport(bureau),
            bureau,
            timestamp: new Date().toISOString(),
          });
        }
      }

      // Mock supabase insert for saving reports
      (mockSupabase.insert as jest.Mock)
        .mockResolvedValueOnce({ error: null })
        .mockResolvedValueOnce({ error: null })
        .mockResolvedValueOnce({ error: null });

      const results = await CreditBureauService.getAllCreditReports("user-1");
      // The method returns a partial record — it should have keys for successful fetches
      expect(results).toBeDefined();
    });
  });

  // -----------------------------------------------------------------------
  // submitDispute
  // -----------------------------------------------------------------------

  describe("submitDispute", () => {
    beforeEach(() => {
      const config = makeSandboxConfig();
      CreditBureauService.initializeFromConfig(config);
    });

    it("refuses without contacting the bureau while credit_bureau_submit is off (R-CR-01, CR-07)", async () => {
      mockFlag.mockResolvedValue(false);
      const equifax = (EquifaxClient as jest.Mock).mock.results.slice(-1)[0]?.value;
      const result = await CreditBureauService.submitDispute("user-1", {
        bureau: "equifax",
        credit_item_id: "item-1",
        dispute_reason: "not_mine",
        dispute_method: "online",
      } as never);
      expect(result).toMatchObject({ success: false, refusal: "submissions_disabled", persisted: false });
      expect(mockFlag).toHaveBeenCalledWith("credit_bureau_submit");
      expect(equifax.submitDispute).not.toHaveBeenCalled();
    });

    it("should submit dispute successfully to Equifax and report it persisted", async () => {
      const clientInstance = (EquifaxClient as jest.Mock).mock.results.slice(
        -1,
      )[0]?.value;
      if (clientInstance) {
        clientInstance.submitDispute.mockResolvedValueOnce({
          success: true,
          bureau: "equifax",
          timestamp: new Date().toISOString(),
          reference_id: "disp-ref-123",
        });
      }

      // Mock supabase insert for saving dispute record
      (mockSupabase.insert as jest.Mock).mockResolvedValueOnce({ error: null });

      const result = await CreditBureauService.submitDispute("user-1", {
        bureau: "equifax",
        credit_item_id: "item-1",
        dispute_reason: "not_mine",
        dispute_method: "online",
      });

      expect(result.success).toBe(true);
      expect(result.bureau).toBe("equifax");
      expect(result.persisted).toBe(true);
      expect(result.persistenceError).toBeUndefined();
      expect(mockSupabase.from).toHaveBeenCalledWith("bureau_disputes");
    });

    it("should return error for unknown bureau in dispute", async () => {
      const result = await CreditBureauService.submitDispute("user-1", {
        bureau: "unknown" as Bureau,
        credit_item_id: "item-1",
        dispute_reason: "not_mine",
        dispute_method: "online",
      });

      expect(result.success).toBe(false);
      expect(result.persisted).toBe(false);
    });

    it("should report success:true and persisted:false when the bureau accepts the dispute but the local record fails to save — a failure here must NEVER read as bureau rejection, or the caller will re-file a DUPLICATE dispute", async () => {
      const clientInstance = (ExperianClient as jest.Mock).mock.results.slice(
        -1,
      )[0]?.value;
      if (clientInstance) {
        clientInstance.submitDispute.mockResolvedValueOnce({
          success: true,
          bureau: "experian",
          timestamp: new Date().toISOString(),
          reference_id: "bureau-confirmed-ref-999",
        });
      }

      // bureau_disputes insert fails AFTER the bureau already accepted
      (mockSupabase.insert as jest.Mock).mockResolvedValueOnce({
        error: { message: "relation \"bureau_disputes\" insert failed" },
      });

      const result = await CreditBureauService.submitDispute("user-1", {
        bureau: "experian",
        credit_item_id: "item-42",
        dispute_reason: "not_mine",
        dispute_method: "online",
      });

      // The bureau-side outcome must stay success:true — this is the field
      // most likely to gate a client-side retry.
      expect(result.success).toBe(true);
      expect(result.persisted).toBe(false);
      expect(result.persistenceError).toContain("bureau_disputes");
      // The bureau's own confirmation number must survive even though the
      // local save failed — it is the caller's only proof of filing until
      // the record is reconciled.
      expect(result.reference_id).toBe("bureau-confirmed-ref-999");
    });

    it("should report persisted:false with no persistenceError when the bureau itself declines the dispute (nothing to persist)", async () => {
      const clientInstance = (TransUnionClient as jest.Mock).mock.results.slice(
        -1,
      )[0]?.value;
      if (clientInstance) {
        clientInstance.submitDispute.mockResolvedValueOnce({
          success: false,
          error: "Bureau rejected the dispute payload",
          bureau: "transunion",
          timestamp: new Date().toISOString(),
        });
      }

      const result = await CreditBureauService.submitDispute("user-1", {
        bureau: "transunion",
        credit_item_id: "item-7",
        dispute_reason: "not_mine",
        dispute_method: "online",
      });

      expect(result.success).toBe(false);
      expect(result.persisted).toBe(false);
      expect(result.persistenceError).toBeUndefined();
      // Nothing was accepted by the bureau — saveDisputeRecord must not run.
      expect(mockSupabase.insert).not.toHaveBeenCalled();
    });
  });

  // -----------------------------------------------------------------------
  // analyzeCreditReport
  // -----------------------------------------------------------------------

  describe("analyzeCreditReport", () => {
    it("should identify high utilization as a negative item", async () => {
      const report: CreditReport = {
        id: "rpt-1",
        user_id: "user-1",
        bureau: "experian",
        credit_score: 680,
        report_date: "2026-02-17",
        accounts: [
          {
            id: "acc-1",
            account_number: "1234",
            account_type: "credit_card",
            creditor_name: "Bank A",
            balance: 8000,
            credit_limit: 10000, // 80% utilization
            payment_status: "current",
            opened_date: "2020-01-01",
            payment_history: [],
          },
        ],
        inquiries: [],
        public_records: [],
        raw_data: {},
        created_at: "2026-02-17",
      };

      const analysis = await CreditBureauService.analyzeCreditReport(report);
      expect(analysis.credit_score).toBe(680);
      const highUtil = analysis.negative_items.find(
        (i) => i.type === "high_utilization",
      );
      expect(highUtil).toBeDefined();
      expect(highUtil?.impact).toBe("high");
    });

    it("should identify late payments as a negative item", async () => {
      const report: CreditReport = {
        id: "rpt-2",
        user_id: "user-1",
        bureau: "equifax",
        credit_score: 580,
        report_date: "2026-02-17",
        accounts: [
          {
            id: "acc-1",
            account_number: "1234",
            account_type: "credit_card",
            creditor_name: "Bank A",
            balance: 1000,
            credit_limit: 10000,
            payment_status: "late",
            opened_date: "2020-01-01",
            payment_history: [],
          },
        ],
        inquiries: [],
        public_records: [],
        raw_data: {},
        created_at: "2026-02-17",
      };

      const analysis = await CreditBureauService.analyzeCreditReport(report);
      const latePayments = analysis.negative_items.find(
        (i) => i.type === "late_payments",
      );
      expect(latePayments).toBeDefined();
      expect(latePayments?.impact).toBe("high");
    });

    it("should identify public records as negative items", async () => {
      const report: CreditReport = {
        id: "rpt-3",
        user_id: "user-1",
        bureau: "transunion",
        credit_score: 500,
        report_date: "2026-02-17",
        accounts: [],
        inquiries: [],
        public_records: [
          {
            id: "pr-1",
            record_type: "bankruptcy",
            filing_date: "2025-06-01",
            status: "filed",
          },
        ],
        raw_data: {},
        created_at: "2026-02-17",
      };

      const analysis = await CreditBureauService.analyzeCreditReport(report);
      const publicRecords = analysis.negative_items.find(
        (i) => i.type === "public_records",
      );
      expect(publicRecords).toBeDefined();
    });

    it("should identify too many hard inquiries in last 6 months", async () => {
      const recentDate = new Date();
      recentDate.setMonth(recentDate.getMonth() - 1);

      const report: CreditReport = {
        id: "rpt-4",
        user_id: "user-1",
        bureau: "experian",
        credit_score: 700,
        report_date: "2026-02-17",
        accounts: [],
        inquiries: [
          {
            id: "i1",
            inquiry_date: recentDate.toISOString(),
            creditor_name: "A",
            inquiry_type: "hard",
          },
          {
            id: "i2",
            inquiry_date: recentDate.toISOString(),
            creditor_name: "B",
            inquiry_type: "hard",
          },
          {
            id: "i3",
            inquiry_date: recentDate.toISOString(),
            creditor_name: "C",
            inquiry_type: "hard",
          },
          {
            id: "i4",
            inquiry_date: recentDate.toISOString(),
            creditor_name: "D",
            inquiry_type: "hard",
          },
        ],
        public_records: [],
        raw_data: {},
        created_at: "2026-02-17",
      };

      const analysis = await CreditBureauService.analyzeCreditReport(report);
      const tooMany = analysis.negative_items.find(
        (i) => i.type === "too_many_inquiries",
      );
      expect(tooMany).toBeDefined();
      expect(tooMany?.impact).toBe("medium");
    });

    it("should include positive factors when utilization is low and accounts are current", async () => {
      const report: CreditReport = {
        id: "rpt-5",
        user_id: "user-1",
        bureau: "equifax",
        credit_score: 800,
        report_date: "2026-02-17",
        accounts: [
          {
            id: "acc-1",
            account_number: "1234",
            account_type: "credit_card",
            creditor_name: "Good Bank",
            balance: 500,
            credit_limit: 10000,
            payment_status: "current",
            opened_date: "2015-01-01",
            payment_history: [],
          },
        ],
        inquiries: [],
        public_records: [],
        raw_data: {},
        created_at: "2026-02-17",
      };

      const analysis = await CreditBureauService.analyzeCreditReport(report);
      expect(analysis.positive_factors).toContain("Low credit utilization");
      expect(analysis.positive_factors).toContain("Accounts in good standing");
    });

    it("should return correct score factors based on credit score ranges", async () => {
      // Exceptional: 800+
      const report800: CreditReport = {
        id: "rpt-6",
        user_id: "u1",
        bureau: "experian",
        credit_score: 810,
        report_date: "2026-02-17",
        raw_data: {},
        created_at: "2026-02-17",
      };
      const analysis800 =
        await CreditBureauService.analyzeCreditReport(report800);
      expect(analysis800.score_factors).toContain("Exceptional credit history");

      // Poor: <580
      const report500: CreditReport = {
        id: "rpt-7",
        user_id: "u1",
        bureau: "experian",
        credit_score: 500,
        report_date: "2026-02-17",
        raw_data: {},
        created_at: "2026-02-17",
      };
      const analysis500 =
        await CreditBureauService.analyzeCreditReport(report500);
      expect(analysis500.score_factors).toContain("Poor credit history");
    });
  });

  // -----------------------------------------------------------------------
  // Environment switching (sandbox vs production)
  // -----------------------------------------------------------------------

  describe("environment switching", () => {
    it("should use sandbox base URLs by default", () => {
      CreditBureauService.flushCredentialCache();
      const exp = CreditBureauService.getBureauCredentials("experian");
      const eqf = CreditBureauService.getBureauCredentials("equifax");
      const tu = CreditBureauService.getBureauCredentials("transunion");

      expect(exp.baseUrl).toContain("sandbox");
      expect(eqf.baseUrl).toContain("sandbox");
      expect(tu.baseUrl).toContain("test");
    });

    it("should switch to production base URLs when env is set", () => {
      process.env.BUREAU_API_ENVIRONMENT = "production";
      CreditBureauService.flushCredentialCache();

      const exp = CreditBureauService.getBureauCredentials("experian");
      const eqf = CreditBureauService.getBureauCredentials("equifax");
      const tu = CreditBureauService.getBureauCredentials("transunion");

      expect(exp.baseUrl).toBe("https://us-api.experian.com");
      expect(eqf.baseUrl).toBe("https://api.equifax.com");
      expect(tu.baseUrl).toBe("https://netaccess.transunion.com");
    });

    it("should fall back to sandbox for invalid BUREAU_API_ENVIRONMENT values", () => {
      process.env.BUREAU_API_ENVIRONMENT = "staging"; // invalid
      CreditBureauService.flushCredentialCache();

      const cred = CreditBureauService.getBureauCredentials("experian");
      expect(cred.environment).toBe("sandbox");
    });
  });

  // -----------------------------------------------------------------------
  // Credential cache management
  // -----------------------------------------------------------------------

  describe("credential cache management", () => {
    it("flushCredentialCache should force re-read from env", () => {
      process.env.EXPERIAN_API_KEY = "key-v1";
      CreditBureauService.getBureauCredentials("experian");

      process.env.EXPERIAN_API_KEY = "key-v2";
      // Still cached
      expect(CreditBureauService.getBureauCredentials("experian").apiKey).toBe(
        "key-v1",
      );

      CreditBureauService.flushCredentialCache();
      expect(CreditBureauService.getBureauCredentials("experian").apiKey).toBe(
        "key-v2",
      );
    });

    it("setCredentialCacheTtl should clamp negative values to 0", () => {
      CreditBureauService.setCredentialCacheTtl(-1000);
      // No error; TTL effectively 0 (immediate expiry)
      process.env.EQUIFAX_API_KEY = "val-a";
      CreditBureauService.getBureauCredentials("equifax");

      process.env.EQUIFAX_API_KEY = "val-b";
      const cred = CreditBureauService.getBureauCredentials("equifax");
      expect(cred.apiKey).toBe("val-b"); // immediate expiry means it re-reads
    });
  });

  // -----------------------------------------------------------------------
  // Score history
  // -----------------------------------------------------------------------

  describe("saveScoreHistory", () => {
    it("should insert a record into credit_score_history", async () => {
      (mockSupabase.insert as jest.Mock).mockResolvedValueOnce({ error: null });

      await CreditBureauService.saveScoreHistory(
        "user-1",
        "experian",
        720,
        "rpt-1",
      );

      expect(mockSupabase.from).toHaveBeenCalledWith("credit_score_history");
      expect(mockSupabase.insert).toHaveBeenCalledWith({
        user_id: "user-1",
        bureau: "experian",
        score: 720,
        report_id: "rpt-1",
      });
    });

    it("should not throw when insert fails (non-fatal)", async () => {
      (mockSupabase.insert as jest.Mock).mockResolvedValueOnce({
        error: { message: "DB error" },
      });

      // Should NOT throw
      await expect(
        CreditBureauService.saveScoreHistory("user-1", "equifax", 680, "rpt-2"),
      ).resolves.toBeUndefined();
    });
  });

  describe("getScoreHistory", () => {
    it("should return score history entries for a user", async () => {
      const mockEntries = [
        {
          id: "sh-1",
          user_id: "user-1",
          bureau: "experian",
          score: 720,
          report_id: "rpt-1",
          recorded_at: "2026-03-01T00:00:00Z",
        },
        {
          id: "sh-2",
          user_id: "user-1",
          bureau: "equifax",
          score: 710,
          report_id: "rpt-2",
          recorded_at: "2026-02-15T00:00:00Z",
        },
      ];

      (mockSupabase as any).__setDefaultResolution({
        data: mockEntries,
        error: null,
      });

      const result = await CreditBureauService.getScoreHistory({
        user_id: "user-1",
      });

      expect(result).toEqual(mockEntries);
      expect(mockSupabase.from).toHaveBeenCalledWith("credit_score_history");
      expect(mockSupabase.select).toHaveBeenCalledWith("*");
      expect(mockSupabase.eq).toHaveBeenCalledWith("user_id", "user-1");
      expect(mockSupabase.order).toHaveBeenCalledWith("recorded_at", {
        ascending: false,
      });
    });

    it("should filter by bureau when provided", async () => {
      (mockSupabase as any).__setDefaultResolution({ data: [], error: null });

      await CreditBureauService.getScoreHistory({
        user_id: "user-1",
        bureau: "transunion",
      });

      // eq is called once for user_id and once for bureau
      expect(mockSupabase.eq).toHaveBeenCalledWith("bureau", "transunion");
    });

    it("should apply from_date filter", async () => {
      (mockSupabase as any).__setDefaultResolution({ data: [], error: null });

      await CreditBureauService.getScoreHistory({
        user_id: "user-1",
        from_date: "2026-01-01",
      });

      expect(mockSupabase.gte).toHaveBeenCalledWith(
        "recorded_at",
        "2026-01-01",
      );
    });

    it("should apply to_date filter", async () => {
      (mockSupabase as any).__setDefaultResolution({ data: [], error: null });

      await CreditBureauService.getScoreHistory({
        user_id: "user-1",
        to_date: "2026-03-01",
      });

      expect(mockSupabase.lte).toHaveBeenCalledWith(
        "recorded_at",
        "2026-03-01",
      );
    });

    it("should apply limit when provided", async () => {
      (mockSupabase as any).__setDefaultResolution({ data: [], error: null });

      await CreditBureauService.getScoreHistory({
        user_id: "user-1",
        limit: 10,
      });

      expect(mockSupabase.limit).toHaveBeenCalledWith(10);
    });

    it("should return empty array when data is null", async () => {
      (mockSupabase as any).__setDefaultResolution({
        data: null,
        error: null,
      });

      const result = await CreditBureauService.getScoreHistory({
        user_id: "user-1",
      });

      expect(result).toEqual([]);
    });

    it("should throw when query returns an error", async () => {
      (mockSupabase as any).__setDefaultResolution({
        data: null,
        error: { message: "Database unavailable" },
      });

      await expect(
        CreditBureauService.getScoreHistory({ user_id: "user-1" }),
      ).rejects.toThrow("Failed to retrieve score history");
    });
  });

  // -----------------------------------------------------------------------
  // Bureau connection management
  // -----------------------------------------------------------------------

  describe("getBureauConnectionStatuses", () => {
    it("should return statuses for all three bureaus", async () => {
      (mockSupabase as any).__setDefaultResolution({
        data: [
          {
            bureau: "experian",
            connected: true,
            last_pull_date: "2026-02-20",
            last_score: 730,
          },
          {
            bureau: "equifax",
            connected: false,
            last_pull_date: null,
            last_score: null,
          },
        ],
        error: null,
      });

      const statuses =
        await CreditBureauService.getBureauConnectionStatuses("user-1");

      expect(statuses).toHaveLength(3);
      const exp = statuses.find((s) => s.bureau === "experian");
      expect(exp?.connected).toBe(true);
      expect(exp?.last_score).toBe(730);

      const eqf = statuses.find((s) => s.bureau === "equifax");
      expect(eqf?.connected).toBe(false);

      // TransUnion not in DB — should default to disconnected
      const tu = statuses.find((s) => s.bureau === "transunion");
      expect(tu?.connected).toBe(false);
      expect(tu?.last_pull_date).toBeNull();
      expect(tu?.last_score).toBeNull();
    });

    it("should include environment in all statuses", async () => {
      (mockSupabase as any).__setDefaultResolution({ data: [], error: null });

      const statuses =
        await CreditBureauService.getBureauConnectionStatuses("user-1");

      for (const status of statuses) {
        expect(status.environment).toBe("sandbox");
      }
    });

    it("should throw when query returns an error", async () => {
      (mockSupabase as any).__setDefaultResolution({
        data: null,
        error: { message: "Connection refused" },
      });

      await expect(
        CreditBureauService.getBureauConnectionStatuses("user-1"),
      ).rejects.toThrow("Failed to retrieve bureau connections");
    });
  });

  describe("connectBureau", () => {
    it("should upsert a bureau connection and return connected status", async () => {
      (mockSupabase.upsert as jest.Mock).mockResolvedValueOnce({
        error: null,
      });

      const status = await CreditBureauService.connectBureau(
        "user-1",
        "experian",
      );

      expect(status.bureau).toBe("experian");
      expect(status.connected).toBe(true);
      expect(status.environment).toBe("sandbox");
      expect(mockSupabase.from).toHaveBeenCalledWith("bureau_connections");
      expect(mockSupabase.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          user_id: "user-1",
          bureau: "experian",
          connected: true,
        }),
        { onConflict: "user_id,bureau" },
      );
    });

    it("should throw when upsert fails", async () => {
      (mockSupabase.upsert as jest.Mock).mockResolvedValueOnce({
        error: { message: "Constraint violation" },
      });

      await expect(
        CreditBureauService.connectBureau("user-1", "equifax"),
      ).rejects.toThrow("Failed to connect bureau equifax");
    });
  });

  describe("disconnectBureau", () => {
    it("should update the connection to disconnected", async () => {
      (mockSupabase.update as jest.Mock).mockReturnValueOnce(mockSupabase);

      await CreditBureauService.disconnectBureau("user-1", "transunion");

      expect(mockSupabase.from).toHaveBeenCalledWith("bureau_connections");
      expect(mockSupabase.update).toHaveBeenCalledWith(
        expect.objectContaining({ connected: false }),
      );
    });

    it("should throw when update fails", async () => {
      (mockSupabase as any).__setDefaultResolution({
        data: null,
        error: { message: "Not found" },
      });

      await expect(
        CreditBureauService.disconnectBureau("user-1", "experian"),
      ).rejects.toThrow("Failed to disconnect bureau experian");
    });
  });

  describe("updateBureauLastPull", () => {
    it("should update last_pull_date and last_score", async () => {
      (mockSupabase.update as jest.Mock).mockReturnValueOnce(mockSupabase);

      await CreditBureauService.updateBureauLastPull("user-1", "equifax", 740);

      expect(mockSupabase.from).toHaveBeenCalledWith("bureau_connections");
      expect(mockSupabase.update).toHaveBeenCalledWith(
        expect.objectContaining({
          last_score: 740,
        }),
      );
    });

    it("should not throw when update fails (non-fatal)", async () => {
      (mockSupabase as any).__setDefaultResolution({
        data: null,
        error: { message: "DB error" },
      });

      // Should NOT throw
      await expect(
        CreditBureauService.updateBureauLastPull("user-1", "experian", 700),
      ).resolves.toBeUndefined();
    });
  });

  // -----------------------------------------------------------------------
  // Graceful fallback in getCreditReport
  // -----------------------------------------------------------------------

  // These three used to assert the opposite: that a failing bureau produced a
  // `success: true` response with a generated report and a `fallback_`
  // reference id, and one of them mocked the `saveScoreHistory` insert with
  // the comment "called by mock fallback path" — the suite recorded that the
  // invented score was being written to the user's history, and passed.
  //
  // They were not wrong about the behaviour. They were wrong about it being
  // correct, so they are rewritten rather than deleted.
  describe("getCreditReport — a bureau failure is reported, not manufactured", () => {
    beforeEach(() => {
      const config = makeSandboxConfig();
      CreditBureauService.initializeFromConfig(config);
    });

    it("returns the bureau's failure instead of a generated report", async () => {
      const clientInstance = (ExperianClient as jest.Mock).mock.results.slice(
        -1,
      )[0]?.value;
      if (clientInstance) {
        clientInstance.getCreditReport.mockResolvedValueOnce({
          success: false,
          error: "Bureau API down",
          bureau: "experian",
          timestamp: new Date().toISOString(),
        });
      }

      const result = await CreditBureauService.getCreditReport(
        "user-1",
        "experian",
        "full",
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe("Bureau API down");
      expect(result.data).toBeUndefined();
      expect(result.reference_id).toBeUndefined();
    });

    it("writes nothing to the report or score tables when the bureau fails", async () => {
      const clientInstance = (ExperianClient as jest.Mock).mock.results.slice(
        -1,
      )[0]?.value;
      if (clientInstance) {
        clientInstance.getCreditReport.mockResolvedValueOnce({
          success: false,
          error: "Bureau API down",
          bureau: "experian",
          timestamp: new Date().toISOString(),
        });
      }
      const insertsBefore = (mockSupabase.insert as jest.Mock).mock.calls.length;

      await CreditBureauService.getCreditReport("user-1", "experian", "full");

      // The durable half of the defect: the old path reached saveCreditReport
      // and saveScoreHistory with fabricated data, so a single outage left a
      // permanent invented score behind every chart drawn from that history.
      expect((mockSupabase.insert as jest.Mock).mock.calls.length).toBe(
        insertsBefore,
      );
    });

    it("reports the failure when the whole call chain throws", async () => {
      // Make getUserPII throw
      (mockSupabase.single as jest.Mock).mockResolvedValueOnce({
        data: null,
        error: { message: "Profile DB down" },
      });

      const result = await CreditBureauService.getCreditReport(
        "unknown-user",
        "equifax",
        "full",
      );

      expect(result.success).toBe(false);
      expect(result.bureau).toBe("equifax");
      expect(result.reference_id).toBeUndefined();
    });

    it("should save score history on successful report", async () => {
      const mockReport = makeMockCreditReport("experian");
      const clientInstance = (ExperianClient as jest.Mock).mock.results.slice(
        -1,
      )[0]?.value;
      if (clientInstance) {
        clientInstance.getCreditReport.mockResolvedValueOnce({
          success: true,
          data: mockReport,
          bureau: "experian",
          timestamp: new Date().toISOString(),
        });
      }

      // saveCreditReport insert
      (mockSupabase.insert as jest.Mock)
        .mockResolvedValueOnce({ error: null }) // saveCreditReport
        .mockResolvedValueOnce({ error: null }); // saveScoreHistory

      await CreditBureauService.getCreditReport("user-1", "experian");

      // Verify saveScoreHistory was called via insert
      const insertCalls = (mockSupabase.insert as jest.Mock).mock.calls;
      const scoreHistoryCall = insertCalls.find(
        (call: unknown[]) =>
          typeof call[0] === "object" &&
          call[0] !== null &&
          "score" in (call[0] as Record<string, unknown>),
      );
      expect(scoreHistoryCall).toBeDefined();
    });
  });
});
