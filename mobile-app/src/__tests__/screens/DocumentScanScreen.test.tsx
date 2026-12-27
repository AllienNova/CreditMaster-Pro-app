import React from "react";
import { render, fireEvent, waitFor } from "@testing-library/react-native";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import DocumentScanScreen from "../../../app/documents/scan";
import { geminiApi } from "../../services/api/gemini";

jest.mock("expo-router", () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn() }),
}));

jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock("../../hooks/useTheme", () => ({
  useTheme: () => ({
    colors: {
      background: "#FFFFFF",
      backgroundSecondary: "#F9FAFB",
      card: "#FFFFFF",
      text: "#111827",
      textSecondary: "#6B7280",
      primary: "#10B981",
      secondary: "#3B82F6",
      border: "#E5E7EB",
      error: "#EF4444",
    },
  }),
}));

jest.mock("expo-image-picker", () => ({
  MediaTypeOptions: { Images: "Images" },
  launchImageLibraryAsync: jest.fn().mockResolvedValue({ canceled: true }),
}));

jest.mock("expo-document-picker", () => ({
  getDocumentAsync: jest.fn(),
}));

jest.mock("expo-file-system", () => ({
  EncodingType: { Base64: "base64" },
  readAsStringAsync: jest.fn(),
}));

jest.mock("../../services/api/gemini", () => ({
  geminiApi: {
    analyzeDocument: jest.fn(),
    getAvailability: jest.fn(),
  },
}));

describe("DocumentScanScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("picks a PDF and renders Gemini 4 + Decision 1 triage results", async () => {
    (DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValue({
      canceled: false,
      assets: [
        {
          uri: "file:///tmp/notice.pdf",
          name: "notice.pdf",
          mimeType: "application/pdf",
        },
      ],
    });
    (FileSystem.readAsStringAsync as jest.Mock).mockResolvedValue("JVBERi0=");
    (geminiApi.analyzeDocument as jest.Mock).mockResolvedValue({
      success: true,
      data: {
        extraction: {
          summary: "Duplicate collection notice for $320.",
          issuerOrMerchant: "Apex Recovery",
          documentDate: null,
          dueDate: "2026-12-30",
          totalAmount: "$320.00",
          aprPercent: null,
          accountLast4: "4417",
          lineItems: [],
          potentialIssues: [],
          recommendedNextStep: "Draft validation letter.",
          educationalDisclaimer: "Educational only.",
        },
        triage: {
          documentCategory: "credit_report_or_collection",
          categoryConfidence: 0.9,
          containsBillingOrReportingError: { probability: 0.8, confidence: 0.8 },
          fcraDisputeViable: { probability: 0.85, confidence: 0.85 },
          taxDeductibleCandidate: { probability: 0.1, confidence: 0.9 },
          urgencyLevel: { score: 3, confidence: 0.8 },
        },
        routedActions: [
          {
            id: "fcra-dispute",
            label: "Draft FCRA Dispute Letter",
            reason: "High dispute signal",
            href: "/disputes/new",
            priority: "high",
          },
        ],
      },
    });

    (geminiApi.getAvailability as jest.Mock).mockResolvedValue({
      success: true,
      data: { tools: true, documents: true, vault: false, consent: true },
    });
    const { findByTestId, getByText } = render(<DocumentScanScreen />);
    fireEvent.press(await findByTestId("pick-pdf-btn"));

    await waitFor(() => {
      expect(getByText(/Duplicate collection notice/i)).toBeTruthy();
      expect(getByText(/Draft FCRA Dispute Letter/i)).toBeTruthy();
    });
  });

  it("offers no upload while document reading is off", async () => {
    (geminiApi.getAvailability as jest.Mock).mockResolvedValue({
      success: true,
      data: { tools: true, documents: false, vault: false, consent: true },
    });
    const { findByText, queryByTestId } = render(<DocumentScanScreen />);
    expect(await findByText("This tool isn't available yet")).toBeTruthy();
    expect(queryByTestId("pick-pdf-btn")).toBeNull();
  });
});
