import { NextRequest } from "next/server";

jest.mock("@/lib/auth/jwt-validation");
jest.mock("@/lib/auth/resolve-role", () => ({
  resolveRoleFromDb: jest.fn().mockResolvedValue("premium"),
}));
jest.mock("@/lib/financial/budget-service");
jest.mock("@/lib/auth/rbac");

import { POST } from "../route";
import { PATCH } from "../[id]/route";
import { jwtValidation } from "@/lib/auth/jwt-validation";
import { budgetService } from "@/lib/financial/budget-service";
import { rbac } from "@/lib/auth/rbac";

const validInput = {
  name: "Groceries",
  category: "groceries",
  budgetedAmount: 19.99,
  period: "monthly",
};

function request(method: string, body: unknown, malformed = false) {
  const url = "http://localhost:3000/api/financial/budgets/budget-123";
  return {
    url,
    method,
    headers: new Headers(),
    nextUrl: new URL(url),
    json: malformed
      ? jest.fn().mockRejectedValue(new SyntaxError("Unexpected end of JSON"))
      : jest.fn().mockResolvedValue(body),
  } as unknown as NextRequest;
}

beforeEach(() => {
  jest.clearAllMocks();
  (rbac.hasPermission as jest.Mock).mockReturnValue(true);
  (jwtValidation.validateFromHeaders as jest.Mock).mockResolvedValue({
    valid: true,
    user: { id: "owner-123", email: "owner@example.com", role: "premium" },
  });
  (budgetService.createBudget as jest.Mock).mockResolvedValue({
    id: "budget-123",
  });
  (budgetService.updateBudget as jest.Mock).mockResolvedValue({
    id: "budget-123",
  });
});

const invalidFields: [string, unknown][] = [
  ["name", "   "],
  ["name", 123],
  ["name", null],
  ["name", "a".repeat(201)],
  ["budgetedAmount", 0],
  ["budgetedAmount", -1],
  ["budgetedAmount", "12.50"],
  ["budgetedAmount", null],
  ["budgetedAmount", Infinity],
  ["budgetedAmount", NaN],
  ["budgetedAmount", 1.001],
  ["budgetedAmount", 10000000000000],
  ["period", ""],
  ["period", null],
  ["period", "daily"],
  ["rolloverEnabled", "false"],
  ["rolloverEnabled", 0],
  ["rolloverEnabled", null],
  ["alertThreshold", 80.5],
  ["alertThreshold", -1],
  ["alertThreshold", 101],
  ["alertThreshold", "80"],
  ["alertThreshold", null],
];

describe.each([
  ["POST", POST, "createBudget"],
  ["PATCH", PATCH, "updateBudget"],
] as const)(
  "%s budget payload validation",
  (method, handler, serviceMethod) => {
    it.each(invalidFields)(
      "rejects invalid %s value %p before persistence",
      async (field, value) => {
        const body =
          method === "POST"
            ? { ...validInput, [field]: value }
            : { [field]: value };
        const response = await handler(request(method, body));
        expect(response.status).toBe(400);
        expect(budgetService[serviceMethod]).not.toHaveBeenCalled();
      },
    );

    it.each([null, [], "budget", 12, true])(
      "rejects non-object body %p",
      async (body) => {
        const response = await handler(request(method, body));
        expect(response.status).toBe(400);
        expect(budgetService[serviceMethod]).not.toHaveBeenCalled();
      },
    );

    it("returns 400 for malformed JSON", async () => {
      const response = await handler(request(method, undefined, true));
      expect(response.status).toBe(400);
      expect(budgetService[serviceMethod]).not.toHaveBeenCalled();
    });

    it.each([0.01, 19.99, 9999999999999.99])(
      "accepts representable monetary amount %p",
      async (budgetedAmount) => {
        const body =
          method === "POST"
            ? { ...validInput, budgetedAmount }
            : { budgetedAmount };
        const response = await handler(request(method, body));
        expect(response.status).toBe(method === "POST" ? 201 : 200);
        expect(budgetService[serviceMethod]).toHaveBeenCalledTimes(1);
      },
    );

    it.each(["weekly", "biweekly", "monthly", "quarterly", "yearly"])(
      "accepts the %s period",
      async (period) => {
        const body = method === "POST" ? { ...validInput, period } : { period };
        const response = await handler(request(method, body));
        expect(response.status).toBe(method === "POST" ? 201 : 200);
      },
    );

    it("normalizes names while retaining explicit zero and false and enforcing authenticated ownership", async () => {
      const fields = {
        name: "  Groceries  ",
        alertThreshold: 0,
        rolloverEnabled: false,
      };
      const body = {
        ...(method === "POST" ? validInput : {}),
        ...fields,
        userId: "attacker-123",
      };
      const response = await handler(request(method, body));
      expect(response.status).toBe(method === "POST" ? 201 : 200);
      const normalized = {
        name: "Groceries",
        alertThreshold: 0,
        rolloverEnabled: false,
      };
      if (method === "POST") {
        expect(budgetService.createBudget).toHaveBeenCalledWith({
          ...validInput,
          ...normalized,
          userId: "owner-123",
        });
      } else {
        expect(budgetService.updateBudget).toHaveBeenCalledWith(
          "budget-123",
          "owner-123",
          normalized,
        );
      }
    });
  },
);

describe("PATCH editable fields", () => {
  it.each([{}, { userId: "attacker-123" }, { category: "housing" }])(
    "rejects a payload without editable fields: %p",
    async (body) => {
      const response = await PATCH(request("PATCH", body));
      expect(response.status).toBe(400);
      expect(budgetService.updateBudget).not.toHaveBeenCalled();
    },
  );

  it.each(["false", 0, null])(
    "rejects non-boolean isActive %p",
    async (isActive) => {
      const response = await PATCH(request("PATCH", { isActive }));
      expect(response.status).toBe(400);
      expect(budgetService.updateBudget).not.toHaveBeenCalled();
    },
  );

  it("retains an explicit inactive status", async () => {
    const response = await PATCH(request("PATCH", { isActive: false }));
    expect(response.status).toBe(200);
    expect(budgetService.updateBudget).toHaveBeenCalledWith(
      "budget-123",
      "owner-123",
      { isActive: false },
    );
  });
});
