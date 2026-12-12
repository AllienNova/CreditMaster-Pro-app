/**
 * dispute/templates: the list of template letters (ADR-0020).
 *
 * The route used to serve a second catalogue (letter-templates.ts) whose ids no
 * letter route knew, mapped here onto a mobile shape; the screen also carried
 * its own list of categories, five of whose eight ids matched no category the
 * server has, so those chips always filtered to nothing. The route now serves
 * the one catalogue as DisputeTemplateDTO, with its categories, and the screen
 * renders both as sent.
 */
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import TemplatesScreen from "../../../app/dispute/templates";

const mockGetTemplates = jest.fn();
jest.mock("../../services/api/disputes", () => ({
  disputeResourcesApi: {
    getTemplates: (...a: unknown[]) => mockGetTemplates(...a),
  },
}));

const mockNavigate = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockNavigate, back: jest.fn() }),
}));

function template(id: string, name: string, category: { id: string; name: string }) {
  return {
    id,
    name,
    category,
    scenario: `${name}: what it is for`,
    description: "Longer description",
    tone: "assertive",
    fcraSection: ["§611(a)"],
    additionalLaws: [],
    requiredDocuments: ["Credit report", "ID"],
    bestPractices: [],
    whenToUse: [`When ${name.toLowerCase()} applies`],
    whenNotToUse: [],
    letter: { inputs: [], referencesAccount: false, itemInput: "CREDITOR_NAME" },
  };
}

const INQUIRIES = { id: "inquiries", name: "Hard Inquiry Disputes" };
const STATUS = { id: "account_status", name: "Account Status Errors" };
const ANSWER = {
  success: true,
  data: {
    templates: [
      template("unauthorized_hard_inquiry", "Unauthorized Hard Inquiry", INQUIRIES),
      template("incorrect_account_status", "Incorrect Account Status", STATUS),
    ],
    categories: [
      { ...INQUIRIES, description: "Inquiries" },
      { ...STATUS, description: "Statuses" },
    ],
  },
};

beforeEach(() => {
  jest.clearAllMocks();
  mockGetTemplates.mockResolvedValue(ANSWER);
});

it("renders each template as the server sends it", async () => {
  render(<TemplatesScreen />);

  expect(await screen.findByText("Unauthorized Hard Inquiry")).toBeTruthy();
  expect(screen.getByText("Unauthorized Hard Inquiry: what it is for")).toBeTruthy();
  expect(screen.getAllByText("assertive")).toHaveLength(2);
  expect(screen.getAllByText(/2 docs required/)).toHaveLength(2);
  expect(screen.getByText("When unauthorized hard inquiry applies")).toBeTruthy();
  expect(screen.getByText("2 templates found")).toBeTruthy();
});

it("offers the server's categories, and filters by the one chosen", async () => {
  render(<TemplatesScreen />);
  await screen.findByText("Unauthorized Hard Inquiry");

  expect(screen.getByText("All Templates")).toBeTruthy();
  fireEvent.press(screen.getByText("Account Status Errors"));

  expect(screen.queryByText("Unauthorized Hard Inquiry")).toBeNull();
  expect(screen.getByText("Incorrect Account Status")).toBeTruthy();
  expect(screen.getByText("1 templates found")).toBeTruthy();
});

it("shows no success rate on a template card (G-010)", async () => {
  render(<TemplatesScreen />);
  await screen.findByText("Unauthorized Hard Inquiry");
  expect(screen.queryAllByText(/%\s*success/i)).toHaveLength(0);
});

it("opens a template by its id", async () => {
  render(<TemplatesScreen />);

  fireEvent.press(await screen.findByText("Incorrect Account Status"));

  expect(mockNavigate).toHaveBeenCalledWith({
    pathname: "/dispute/use-template",
    params: { templateId: "incorrect_account_status", templateName: "Incorrect Account Status" },
  });
});

it("shows no letters of its own when the server lists none", async () => {
  mockGetTemplates.mockResolvedValue({ success: true, data: { templates: [], categories: [] } });
  render(<TemplatesScreen />);

  expect(await screen.findByText("0 templates found")).toBeTruthy();
  // No template card of any kind.
  expect(screen.queryByText("Incorrect Account Status")).toBeNull();
});

describe("a list that does not load", () => {
  it.each([
    ["a failed answer", () => mockGetTemplates.mockResolvedValueOnce({ success: false, error: { message: "boom" } })],
    ["a request that throws", () => mockGetTemplates.mockRejectedValueOnce(new Error("network"))],
  ])("says so after %s, rather than showing built-in letters", async (_label, arrange) => {
    arrange();
    render(<TemplatesScreen />);

    expect(await screen.findByText("We could not load dispute templates.")).toBeTruthy();
    expect(screen.queryByText("Unauthorized Hard Inquiry")).toBeNull();
  });

  it("clears the failure when trying again works", async () => {
    mockGetTemplates.mockResolvedValueOnce({ success: false, error: { message: "boom" } });
    render(<TemplatesScreen />);
    await screen.findByText("We could not load dispute templates.");

    fireEvent.press(screen.getByText("Try again"));

    expect(await screen.findByText("Unauthorized Hard Inquiry")).toBeTruthy();
    await waitFor(() => expect(screen.queryByText("We could not load dispute templates.")).toBeNull());
  });
});
