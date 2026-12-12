/** @jest-environment node */
const mockInsert = jest.fn();
const mockRpc = jest.fn();
const mockFrom = jest.fn();
jest.mock("@/lib/supabase/service-role", () => ({
  getServiceRoleClient: () => ({ from: (...a: unknown[]) => mockFrom(...a), rpc: (...a: unknown[]) => mockRpc(...a) }),
}));

import {
  PULL_INSTRUCTION_VERSION,
  consumePullConsent,
  pullInstructionText,
  purposeFor,
  recordPullInstruction,
} from "../pull-consent";

describe("pull-consent (R-CR-01)", () => {
  beforeEach(() => {
    mockFrom.mockReturnValue({ insert: mockInsert });
  });

  it("maps each report type to its own purpose", () => {
    expect([purposeFor("full"), purposeFor("monitoring"), purposeFor("score_only")]).toEqual([
      "consumer_report_review",
      "credit_monitoring",
      "credit_score_review",
    ]);
  });

  it("names the bureau, the report and the FCRA basis in the instruction", () => {
    const text = pullInstructionText("transunion", "score_only");
    expect(text).toContain("my credit score from TransUnion");
    expect(text).toContain("15 U.S.C. 1681b(a)(2)");
  });

  it("records the server's instruction text, version and purpose", async () => {
    mockInsert.mockResolvedValue({ error: null });
    await recordPullInstruction({ userId: "u1", bureau: "experian", reportType: "monitoring", userAgent: "UA" });
    expect(mockFrom).toHaveBeenCalledWith("credit_pull_consents");
    expect(mockInsert).toHaveBeenCalledWith({
      user_id: "u1",
      bureau: "experian",
      report_type: "monitoring",
      purpose: "credit_monitoring",
      instruction_version: PULL_INSTRUCTION_VERSION,
      instruction_text: pullInstructionText("experian", "monitoring"),
      user_agent: "UA",
    });
  });

  it("throws when the instruction cannot be stored", async () => {
    mockInsert.mockResolvedValue({ error: { message: "denied" } });
    await expect(
      recordPullInstruction({ userId: "u1", bureau: "experian", reportType: "full", userAgent: null }),
    ).rejects.toThrow("credit_pull_consents insert failed: denied");
  });

  it("returns the consumed consent", async () => {
    mockRpc.mockResolvedValue({ data: [{ consent_id: "c1", purpose: "consumer_report_review" }], error: null });
    expect(await consumePullConsent("u1", "equifax", "full")).toEqual({ consentId: "c1", purpose: "consumer_report_review" });
    expect(mockRpc).toHaveBeenCalledWith("consume_credit_pull_consent", {
      p_user_id: "u1",
      p_bureau: "equifax",
      p_report_type: "full",
    });
  });

  it.each([[[]], [null]])("returns null when there is no fresh consent (%j)", async (data) => {
    mockRpc.mockResolvedValue({ data, error: null });
    expect(await consumePullConsent("u1", "equifax", "full")).toBeNull();
  });

  it("throws when the store cannot answer", async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: "timeout" } });
    await expect(consumePullConsent("u1", "equifax", "full")).rejects.toThrow("timeout");
  });

  it("throws when the stored purpose does not match the report type", async () => {
    mockRpc.mockResolvedValue({ data: [{ consent_id: "c1", purpose: "credit_monitoring" }], error: null });
    await expect(consumePullConsent("u1", "equifax", "full")).rejects.toThrow("does not match full");
  });
});
