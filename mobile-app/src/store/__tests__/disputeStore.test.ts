/**
 * Fynvita Dispute Store Unit Tests
 */

import { act } from "@testing-library/react-native";
import {
  useDisputeStore,
  selectDisputesByStatus,
  selectActiveDisputes,
  selectDisputeStats,
} from "../disputeStore";

// Mock API services
jest.mock("../../services/api", () => ({
  disputeApi: {
    getAll: jest.fn(),
    getById: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    send: jest.fn(),
  },
  disputeLetterApi: {
    writeAiLetter: jest.fn(),
    writeStrategyLetter: jest.fn(),
    writeTemplateLetter: jest.fn(),
  },
  disputeResourcesApi: {
    getReasons: jest.fn(),
  },
}));

const {
  disputeApi,
  disputeLetterApi,
  disputeResourcesApi,
} = require("../../services/api");

import type { Dispute } from "../../services/api/types";

// Helper to create mock Dispute objects with required fields
const createMockDispute = (overrides: Partial<Dispute> = {}): Dispute => ({
  id: overrides.id || "1",
  userId: overrides.userId || "user-1",
  bureau: overrides.bureau || "experian",
  status: overrides.status || "pending",
  itemType: overrides.itemType || "late_payment",
  creditorName: overrides.creditorName || "Test Creditor",
  disputeReason: overrides.disputeReason || "Incorrect information",
  createdAt: overrides.createdAt || new Date().toISOString(),
});

describe("Dispute Store", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useDisputeStore.getState().resetStore();
  });

  describe("Initial State", () => {
    it("should have correct initial state", () => {
      const state = useDisputeStore.getState();
      expect(state.disputes).toEqual([]);
      expect(state.currentDispute).toBeNull();
      expect(state.isLoading).toBe(false);
      expect(state.error).toBeNull();
    });
  });

  describe("fetchDisputes", () => {
    it("should fetch disputes successfully", async () => {
      const mockDisputes = [
        createMockDispute({ id: "1", status: "pending", bureau: "experian" }),
        createMockDispute({ id: "2", status: "resolved", bureau: "equifax" }),
      ];

      disputeApi.getAll.mockResolvedValueOnce({
        success: true,
        data: { items: mockDisputes, total: 2 },
      });

      await act(async () => {
        await useDisputeStore.getState().fetchDisputes();
      });

      const state = useDisputeStore.getState();
      expect(state.disputes).toEqual(mockDisputes);
      expect(state.totalDisputes).toBe(2);
      expect(state.isLoading).toBe(false);
    });

    it("should handle fetch error", async () => {
      disputeApi.getAll.mockResolvedValueOnce({
        success: false,
        error: { message: "Failed to fetch" },
      });

      await act(async () => {
        await useDisputeStore.getState().fetchDisputes();
      });

      expect(useDisputeStore.getState().error).toBe("Failed to fetch");
    });
  });

  describe("fetchDisputeById", () => {
    it("reads one dispute", async () => {
      const dispute = createMockDispute({ id: "d1" });
      disputeApi.getById.mockResolvedValueOnce({ success: true, data: dispute });

      await act(async () => {
        await useDisputeStore.getState().fetchDisputeById("d1");
      });

      expect(useDisputeStore.getState().currentDispute).toEqual(dispute);
      expect(useDisputeStore.getState().isLoading).toBe(false);
    });

    // The detail screen showed the copy it held, as current, after the read failed.
    it("holds no copy of the dispute after a read of it fails", async () => {
      disputeApi.getById
        .mockResolvedValueOnce({ success: true, data: createMockDispute({ id: "d1" }) })
        .mockResolvedValueOnce({ success: false, error: { code: "HTTP_500", message: "Failed to fetch dispute" } });

      await act(async () => {
        await useDisputeStore.getState().fetchDisputeById("d1");
        await useDisputeStore.getState().fetchDisputeById("d1");
      });

      expect(useDisputeStore.getState().currentDispute).toBeNull();
      expect(useDisputeStore.getState().error).toBe("Failed to fetch dispute");
    });
  });

  describe("createDispute", () => {
    it("should create dispute successfully", async () => {
      const newDispute = createMockDispute({
        id: "1",
        status: "pending",
        bureau: "experian",
      });

      disputeApi.create.mockResolvedValueOnce({
        success: true,
        data: newDispute,
      });

      let result;
      await act(async () => {
        result = await useDisputeStore.getState().createDispute({
          bureau: "experian",
          status: "pending",
          itemType: "late_payment",
          creditorName: "Test Creditor",
          disputeReason: "Incorrect information",
        });
      });

      expect(result).toEqual(newDispute);
      expect(useDisputeStore.getState().disputes).toContainEqual(newDispute);
    });

    it("should return null on create failure", async () => {
      disputeApi.create.mockResolvedValueOnce({
        success: false,
        error: { message: "Create failed" },
      });

      let result;
      await act(async () => {
        result = await useDisputeStore.getState().createDispute({
          bureau: "experian",
          status: "pending",
          itemType: "late_payment",
          creditorName: "Test Creditor",
          disputeReason: "Incorrect information",
        });
      });

      expect(result).toBeNull();
      expect(useDisputeStore.getState().error).toBe("Create failed");
    });
  });

  describe("updateDispute", () => {
    it("should update dispute successfully", async () => {
      useDisputeStore.setState({
        disputes: [
          createMockDispute({ id: "1", status: "pending", bureau: "experian" }),
        ],
      });

      disputeApi.update.mockResolvedValueOnce({
        success: true,
        data: createMockDispute({
          id: "1",
          status: "in_progress",
          bureau: "experian",
        }),
      });

      let result;
      await act(async () => {
        result = await useDisputeStore
          .getState()
          .updateDispute("1", { status: "in_progress" });
      });

      expect(result).toBe(true);
      expect(useDisputeStore.getState().disputes[0].status).toBe("in_progress");
    });
  });

  describe("deleteDispute", () => {
    it("should delete dispute successfully", async () => {
      useDisputeStore.setState({
        disputes: [
          createMockDispute({ id: "1" }),
          createMockDispute({ id: "2" }),
        ],
        totalDisputes: 2,
      });

      disputeApi.delete.mockResolvedValueOnce({ success: true });

      let result;
      await act(async () => {
        result = await useDisputeStore.getState().deleteDispute("1");
      });

      expect(result).toBe(true);
      expect(useDisputeStore.getState().disputes).toHaveLength(1);
      expect(useDisputeStore.getState().totalDisputes).toBe(1);
    });
  });

  describe("sendDispute", () => {
    it("should send dispute successfully", async () => {
      useDisputeStore.setState({
        disputes: [createMockDispute({ id: "1", status: "pending" })],
      });

      disputeApi.send.mockResolvedValueOnce({
        success: true,
        data: createMockDispute({ id: "1", status: "sent" }),
      });

      let result;
      await act(async () => {
        result = await useDisputeStore.getState().sendDispute("1");
      });

      expect(result).toBe(true);
      expect(useDisputeStore.getState().disputes[0].status).toBe("sent");
    });
  });

  // Until 2026-10-24 this asked the template route for a template named after
  // the dispute type, or a /disputes/{id}/generate route that never existed,
  // and read a `letter` field neither answers: it never wrote a letter. It now
  // asks POST /api/disputes/generate in AI mode (ADR-0019).
  describe("AI Letter Generation", () => {
    const REQUEST = {
      bureau: "experian" as const,
      itemType: "Late Payment",
      itemDescription: "Chase Sapphire",
      reason: "I paid on time",
    };
    const PROFILE_TEXT =
      "A dispute letter is signed with your full name and carries your address as its return address. Add your address in Settings → Profile.";

    async function write() {
      let result;
      await act(async () => {
        result = await useDisputeStore.getState().generateAILetter(REQUEST);
      });
      return result;
    }

    // The screen keeps the letter, tied to the dispute it was written for; the
    // store kept a second copy that nothing read, removed 2026-10-24.
    it("writes the letter from the dispute", async () => {
      disputeLetterApi.writeAiLetter.mockResolvedValueOnce({
        success: true,
        data: { disputeLetter: "THE SIGNED LETTER", mode: "ai" },
      });

      expect(await write()).toEqual({ written: true, letter: "THE SIGNED LETTER" });
      expect(disputeLetterApi.writeAiLetter).toHaveBeenCalledWith(REQUEST);
      expect(useDisputeStore.getState().isGeneratingLetter).toBe(false);
    });

    // A letter costs credits: a second tap can land before the button disables.
    it("sends one request while a letter is being written, however quickly it is asked again", async () => {
      let answer!: (value: unknown) => void;
      disputeLetterApi.writeAiLetter.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
      const { generateAILetter } = useDisputeStore.getState();
      let first!: Promise<unknown>;
      let second: unknown;

      await act(async () => {
        first = generateAILetter(REQUEST);
        second = await generateAILetter(REQUEST);
      });
      await act(async () => {
        answer({ success: true, data: { disputeLetter: "THE SIGNED LETTER" } });
        await first;
      });

      expect(second).toEqual({ written: false, reason: "in_progress" });
      expect(await first).toEqual({ written: true, letter: "THE SIGNED LETTER" });
      expect(disputeLetterApi.writeAiLetter).toHaveBeenCalledTimes(1);
    });

    it("says when the profile cannot sign the letter", async () => {
      disputeLetterApi.writeAiLetter.mockResolvedValueOnce({
        success: false,
        error: {
          code: "HTTP_422",
          message: PROFILE_TEXT,
          details: { success: false, error: PROFILE_TEXT, reason: "profile_incomplete", missing: ["address"] },
        },
      });

      expect(await write()).toEqual({
        written: false,
        reason: "profile_incomplete",
        message: PROFILE_TEXT,
      });
      expect(useDisputeStore.getState().error).toBe(PROFILE_TEXT);
    });

    it("passes on the route's own refusal", async () => {
      disputeLetterApi.writeAiLetter.mockResolvedValueOnce({
        success: false,
        error: {
          code: "HTTP_402",
          message: "Insufficient credits",
          details: { success: false, error: "Insufficient credits", code: "INSUFFICIENT_CREDITS" },
        },
      });

      expect(await write()).toEqual({ written: false, reason: "failed", message: "Insufficient credits" });
      expect(useDisputeStore.getState().error).toBe("Insufficient credits");
    });

    it.each([
      ["an answer that is not the route's", { success: false, error: { code: "HTTP_502", message: "HTTP 502", details: {} } }],
      ["no answer", { success: false, error: { code: "NETWORK_ERROR", message: "Network request failed" } }],
      ["an answer without a letter", { success: true, data: {} }],
      ["a blank letter", { success: true, data: { disputeLetter: " \n " } }],
    ])("names the failure for %s", async (_label, response) => {
      disputeLetterApi.writeAiLetter.mockResolvedValueOnce(response);

      expect(await write()).toEqual({
        written: false,
        reason: "failed",
        message: "We couldn't write your letter. Check your connection and try again.",
      });
    });

    it("does not call a lost answer a failure", async () => {
      disputeLetterApi.writeAiLetter.mockResolvedValueOnce({
        success: false,
        error: { code: "TIMEOUT", message: "Request timed out" },
      });

      expect(await write()).toEqual({
        written: false,
        reason: "timed_out",
        message:
          "We didn't hear back in time, so your letter may have been written and charged without reaching you. Check your credits before you try again.",
      });
    });

    it("names the failure when the request throws", async () => {
      disputeLetterApi.writeAiLetter.mockRejectedValueOnce(new Error("boom"));

      expect(await write()).toEqual({
        written: false,
        reason: "failed",
        message: "We couldn't write your letter. Check your connection and try again.",
      });
      expect(useDisputeStore.getState().isGeneratingLetter).toBe(false);
    });

  });

  // Strategy letters cost credits like AI letters; template letters call no
  // model and cost nothing (ADR-0020). All share one request at a time.
  describe("Strategy and template letters", () => {
    const STRATEGY_REQUEST = {
      strategyId: "debt_validation",
      variables: { COLLECTOR_NAME: "Acme Recovery", ORIGINAL_CREDITOR: "Chase", AMOUNT: "$450" },
      recipientAddress: "PO Box 1\nAustin, TX",
    };
    const TEMPLATE_REQUEST = {
      templateId: "unauthorized_hard_inquiry",
      variables: { CREDITOR_NAME: "Capital One", INQUIRY_DATE: "March 2026" },
      bureau: "equifax" as const,
    };
    const LOST = { success: false, error: { code: "TIMEOUT", message: "Request timed out" } };

    it("writes a strategy letter from its request", async () => {
      disputeLetterApi.writeStrategyLetter.mockResolvedValueOnce({
        success: true,
        data: { disputeLetter: "THE STRATEGY LETTER", mode: "strategy" },
      });
      let result;
      await act(async () => {
        result = await useDisputeStore.getState().generateStrategyLetter(STRATEGY_REQUEST);
      });

      expect(result).toEqual({ written: true, letter: "THE STRATEGY LETTER" });
      expect(disputeLetterApi.writeStrategyLetter).toHaveBeenCalledWith(STRATEGY_REQUEST);
    });

    it("writes a template letter from its request", async () => {
      disputeLetterApi.writeTemplateLetter.mockResolvedValueOnce({
        success: true,
        data: { disputeLetter: "THE TEMPLATE LETTER", mode: "template" },
      });
      let result;
      await act(async () => {
        result = await useDisputeStore.getState().generateTemplateLetter(TEMPLATE_REQUEST);
      });

      expect(result).toEqual({ written: true, letter: "THE TEMPLATE LETTER" });
      expect(disputeLetterApi.writeTemplateLetter).toHaveBeenCalledWith(TEMPLATE_REQUEST);
    });

    it("sends no second letter request of any kind while one is on its way", async () => {
      let answer!: (value: unknown) => void;
      disputeLetterApi.writeStrategyLetter.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
      const { generateStrategyLetter, generateTemplateLetter } = useDisputeStore.getState();
      let first!: Promise<unknown>;
      let second: unknown;

      await act(async () => {
        first = generateStrategyLetter(STRATEGY_REQUEST);
        second = await generateTemplateLetter(TEMPLATE_REQUEST);
      });
      await act(async () => {
        answer({ success: true, data: { disputeLetter: "THE STRATEGY LETTER" } });
        await first;
      });

      expect(second).toEqual({ written: false, reason: "in_progress" });
      expect(disputeLetterApi.writeTemplateLetter).not.toHaveBeenCalled();
      expect(useDisputeStore.getState().isGeneratingLetter).toBe(false);
    });

    it("warns that a lost strategy letter may have been charged", async () => {
      disputeLetterApi.writeStrategyLetter.mockResolvedValueOnce(LOST);
      let result;
      await act(async () => {
        result = await useDisputeStore.getState().generateStrategyLetter(STRATEGY_REQUEST);
      });

      expect(result).toEqual({
        written: false,
        reason: "timed_out",
        message:
          "We didn't hear back in time, so your letter may have been written and charged without reaching you. Check your credits before you try again.",
      });
    });

    it("does not warn of a charge for a lost template letter, which costs nothing", async () => {
      disputeLetterApi.writeTemplateLetter.mockResolvedValueOnce(LOST);
      let result;
      await act(async () => {
        result = await useDisputeStore.getState().generateTemplateLetter(TEMPLATE_REQUEST);
      });

      expect(result).toEqual({
        written: false,
        reason: "timed_out",
        message: "We didn't hear back in time. Check your connection and try again.",
      });
    });

    it("says when the profile cannot sign a template letter", async () => {
      const text = "Add your full name in Settings → Profile.";
      disputeLetterApi.writeTemplateLetter.mockResolvedValueOnce({
        success: false,
        error: { code: "HTTP_422", message: text, details: { error: text, reason: "profile_incomplete" } },
      });
      let result;
      await act(async () => {
        result = await useDisputeStore.getState().generateTemplateLetter(TEMPLATE_REQUEST);
      });

      expect(result).toEqual({ written: false, reason: "profile_incomplete", message: text });
      expect(useDisputeStore.getState().error).toBe(text);
    });
  });

  describe("Filters", () => {
    it("should set status filter and refetch", async () => {
      disputeApi.getAll.mockResolvedValue({
        success: true,
        data: { items: [], total: 0 },
      });

      await act(async () => {
        useDisputeStore.getState().setStatusFilter("pending");
      });

      expect(useDisputeStore.getState().statusFilter).toBe("pending");
      expect(disputeApi.getAll).toHaveBeenCalled();
    });

    it("should set bureau filter and refetch", async () => {
      disputeApi.getAll.mockResolvedValue({
        success: true,
        data: { items: [], total: 0 },
      });

      await act(async () => {
        useDisputeStore.getState().setBureauFilter("experian");
      });

      expect(useDisputeStore.getState().bureauFilter).toBe("experian");
    });
  });

  describe("Selectors", () => {
    it("selectDisputesByStatus should filter by status", () => {
      const state = {
        disputes: [
          { id: "1", status: "pending" },
          { id: "2", status: "resolved" },
          { id: "3", status: "pending" },
        ],
      };
      expect(selectDisputesByStatus("pending")(state as any)).toHaveLength(2);
    });

    it("selectActiveDisputes should return active disputes", () => {
      const state = {
        disputes: [
          { id: "1", status: "pending" },
          { id: "2", status: "in_progress" },
          { id: "3", status: "resolved" },
          { id: "4", status: "under_review" },
        ],
      };
      expect(selectActiveDisputes(state as any)).toHaveLength(3);
    });

    it("selectDisputeStats should calculate stats", () => {
      const state = {
        totalDisputes: 5,
        disputes: [
          { status: "pending" },
          { status: "pending" },
          { status: "in_progress" },
          { status: "resolved" },
          { status: "rejected" },
        ],
      };
      const stats = selectDisputeStats(state as any);
      expect(stats.total).toBe(5);
      expect(stats.pending).toBe(2);
      expect(stats.inProgress).toBe(1);
      expect(stats.resolved).toBe(1);
      expect(stats.rejected).toBe(1);
    });
  });
});

describe("dispute reasons", () => {
  const load = async (response: unknown) => {
    useDisputeStore.setState({ reasons: [], error: null });
    disputeResourcesApi.getReasons.mockResolvedValue(response);
    await act(async () => {
      await useDisputeStore.getState().fetchReasons();
    });
    return useDisputeStore.getState();
  };

  it("keeps the reasons the server sent", async () => {
    const reasons = [{ id: "r1" }];
    const state = await load({ success: true, data: { reasons } });
    expect(state.reasons).toEqual(reasons);
    expect(state.error).toBeNull();
  });

  it("reports a failure, with or without a server message", async () => {
    const explained = await load({ success: false, error: { message: "No" } });
    expect(explained.error).toBe("No");
    const silent = await load({ success: false });
    expect(silent.error).toBeTruthy();
    expect(silent.reasons).toEqual([]);
  });
});
