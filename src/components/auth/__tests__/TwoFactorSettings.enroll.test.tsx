/**
 * Turning on 2FA must verify the factor that was just enrolled. It used to
 * look the id up via listFactors().totp, which only lists VERIFIED factors,
 * so verification always failed with "Failed to get factor ID".
 */
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const mockVerifyCalls: Array<[string, string]> = [];

jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "u1", email: "a@x.com" } }),
}));

jest.mock("@/lib/auth/auth-service", () => ({
  authService: {
    // Mirrors auth-js: a fresh, unverified factor is NOT in totp[].
    getMFAFactors: async () => ({ totp: [], all: [{ id: "factor-new", status: "unverified" }] }),
    enableTwoFactor: async () => ({
      success: true,
      factorId: "factor-new",
      qrCode: "data:image/svg+xml;utf-8,<svg/>",
      secret: "SECRET",
    }),
    verifyTwoFactor: async (id: string, code: string) => {
      mockVerifyCalls.push([id, code]);
      return { success: true };
    },
    disableTwoFactor: async () => ({ success: true }),
  },
}));

import TwoFactorSettings from "../TwoFactorSettings";

describe("TwoFactorSettings enrolment", () => {
  it("verifies the factor returned by enroll", async () => {
    render(<TwoFactorSettings />);
    fireEvent.click(await screen.findByRole("button", { name: /Enable Two-Factor Authentication/ }));

    const input = await screen.findByPlaceholderText("Enter 6-digit code");
    fireEvent.change(input, { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /Verify & Enable/ }));

    await waitFor(() => expect(mockVerifyCalls).toEqual([["factor-new", "123456"]]));
    expect(
      await screen.findByText("Two-factor authentication enabled successfully!"),
    ).toBeInTheDocument();
  });
});
