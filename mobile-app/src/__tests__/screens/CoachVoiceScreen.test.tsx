import React from "react";
import { render, fireEvent, waitFor } from "@testing-library/react-native";
import CoachVoiceScreen from "../../../app/coach/voice";
import { geminiApi } from "../../services/api/gemini";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));

jest.mock("../../hooks/useTheme", () => ({
  useTheme: () => ({
    colors: {
      background: "#FFFFFF",
      backgroundSecondary: "#F9FAFB",
      card: "#FFFFFF",
      text: "#111827",
      textSecondary: "#6B7280",
      textMuted: "#9CA3AF",
      primary: "#10B981",
      secondary: "#3B82F6",
      border: "#E5E7EB",
      error: "#EF4444",
    },
  }),
}));

jest.mock("../../services/api/gemini", () => ({
  geminiApi: {
    getAvailability: jest.fn(),
    runResearch: jest.fn(),
  },
}));

jest.mock("../../utils/openExternalUrl", () => ({
  openExternalUrl: jest.fn().mockResolvedValue(true),
}));

describe("CoachVoiceScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("says the tool is not available while it is switched off", async () => {
    (geminiApi.getAvailability as jest.Mock).mockResolvedValue({
      success: true,
      data: { tools: false, documents: false, vault: false, consent: false },
    });
    const { findByText, queryByTestId } = render(<CoachVoiceScreen />);
    expect(await findByText("This tool isn't available yet")).toBeTruthy();
    expect(queryByTestId("research-query-input")).toBeNull();
  });

  it("asks for consent, and links to where it is given", async () => {
    (geminiApi.getAvailability as jest.Mock).mockResolvedValue({
      success: true,
      data: { tools: true, documents: false, vault: false, consent: false },
    });
    const { findByText, queryByTestId } = render(<CoachVoiceScreen />);
    fireEvent.press(await findByText("Open Privacy settings"));
    expect(mockPush).toHaveBeenCalledWith("/settings/privacy");
    expect(queryByTestId("research-query-input")).toBeNull();
  });

  it("runs grounded research and renders citations", async () => {
    (geminiApi.runResearch as jest.Mock).mockResolvedValue({
      success: true,
      data: {
        mode: "grounded",
        interactionId: "int-1",
        answer: "Verified IRS limits apply.",
        citations: [{ title: "IRS.gov", url: "https://www.irs.gov" }],
      },
    });

    (geminiApi.getAvailability as jest.Mock).mockResolvedValue({
      success: true,
      data: { tools: true, documents: false, vault: false, consent: true },
    });
    const { findByTestId, getByTestId, getByText } = render(<CoachVoiceScreen />);
    fireEvent.changeText(
      await findByTestId("research-query-input"),
      "2026 IRA limits",
    );
    fireEvent.press(getByTestId("run-research-btn"));

    await waitFor(() => {
      expect(getByText(/Verified IRS limits apply/i)).toBeTruthy();
      expect(getByText("IRS.gov")).toBeTruthy();
    });
  });
});
