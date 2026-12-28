/**
 * The setup flow end to end: welcome, profile, goals, connect, finish.
 */

import React from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import WelcomePage from "../page";
import ProfilePage from "../profile/page";
import GoalsPage from "../goals/page";
import ConnectPage from "../connect/page";
import CompletePage from "../complete/page";
import OnboardingLayout from "../layout";
import {
  connectBankWithPlaid,
  PlaidLinkCancelled,
} from "@/lib/plaid/open-plaid-link";
import { rememberIntendedPlan } from "@/lib/billing/intended-plan";

const mockPush = jest.fn();
let mockPathname = "/onboarding";
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => mockPathname,
}));

jest.mock("@/lib/plaid/open-plaid-link", () => ({
  ...jest.requireActual("@/lib/plaid/open-plaid-link"),
  connectBankWithPlaid: jest.fn(),
}));

const PROGRESS = "/api/onboarding/progress";
const originalFetch = global.fetch;

interface Call {
  key: string;
  body: Record<string, any> | undefined; // eslint-disable-line @typescript-eslint/no-explicit-any
}
let calls: Call[] = [];
let failing: Set<string>;
let saved: Record<string, unknown>;

function callsTo(key: string): Call[] {
  return calls.filter((call) => call.key === key);
}

function lastSave() {
  return callsTo(`POST ${PROGRESS}`).at(-1)?.body;
}

beforeEach(() => {
  calls = [];
  failing = new Set();
  saved = { current_step: 1, completed_steps: [], form_data: {} };
  mockPathname = "/onboarding";
  window.sessionStorage.clear();
  global.fetch = jest.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${String(url)}`;
    calls.push({
      key,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    return {
      ok: !failing.has(key),
      status: failing.has(key) ? 500 : 200,
      json: async () => saved,
    } as Response;
  }) as typeof fetch;
});

afterEach(() => {
  global.fetch = originalFetch;
});

const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole("button", { name }));

describe("Welcome", () => {
  it("starts setup and claims nothing that is switched off", () => {
    const { container } = render(<WelcomePage />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Welcome to Fynvita",
    );
    expect(screen.getByRole("link", { name: "Start setup" })).toHaveAttribute(
      "href",
      "/onboarding/profile",
    );
    expect(container).not.toHaveTextContent(
      /all bureaus|automated disputes|one click|verify your identity/i,
    );
  });
});

describe("Layout", () => {
  it("labels progress, marks the current step and offers a way out", () => {
    mockPathname = "/onboarding/goals";
    render(
      <OnboardingLayout>
        <h1>Child</h1>
      </OnboardingLayout>,
    );
    const progress = screen.getByRole("navigation", { name: "Setup progress" });
    expect(progress).toHaveTextContent("Step 3 of 5: Goals");
    const items = within(progress).getAllByRole("listitem");
    expect(items[2]).toHaveAttribute("aria-current", "step");
    expect(items[0]).toHaveTextContent("Welcome, done");
    expect(screen.getByRole("link", { name: "Skip for now" })).toHaveAttribute(
      "href",
      "/dashboard",
    );
    expect(screen.getAllByRole("heading")).toHaveLength(1);
  });
});

describe("Profile", () => {
  async function fillBasics() {
    await screen.findByLabelText("First name");
    type("First name", "Ada");
    type("Last name", "Lovelace");
    type("Phone number", "5551234567");
    type("Date of birth", "1990-05-01");
    press("Continue");
  }

  it("can be finished without an address, and saves the real profile", async () => {
    render(<ProfilePage />);
    await fillBasics();
    press("Next: goals");
    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith("/onboarding/goals"),
    );
    expect(callsTo("PATCH /api/profile")[0].body).toEqual({
      full_name: "Ada Lovelace",
      phone: "(555) 123-4567",
    });
    expect(lastSave()).toMatchObject({
      current_step: 3,
      completed_steps: [2],
      form_data: { step_2: { firstName: "Ada" } },
    });
  });

  it("saves a complete address", async () => {
    render(<ProfilePage />);
    await fillBasics();
    type("Street address", "1 Main Street");
    type("City", "Boston");
    type("State", "MA");
    type("ZIP code", "02108");
    press("Next: goals");
    await waitFor(() => expect(mockPush).toHaveBeenCalled());
    expect(callsTo("PATCH /api/profile")[0].body?.address).toBe(
      "1 Main Street, Boston, MA 02108",
    );
  });

  it("explains a half-filled or invalid address and stays put", async () => {
    render(<ProfilePage />);
    await fillBasics();
    type("City", "Boston");
    press("Next: goals");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /all four address fields/i,
    );
    type("ZIP code", "12");
    press("Next: goals");
    expect(
      screen.getByText("Please enter a valid ZIP code"),
    ).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("ties each error to its field", async () => {
    render(<ProfilePage />);
    await screen.findByLabelText("First name");
    press("Continue");
    const field = screen.getByLabelText("First name");
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveAccessibleDescription(/valid first name/i);
    fireEvent.blur(field);
    expect(screen.queryByLabelText("Street address")).not.toBeInTheDocument();
  });

  it("asks for no SSN and drops one saved by an older version", async () => {
    saved = {
      current_step: 2,
      completed_steps: [1],
      form_data: { step_2: { firstName: "Ada", ssn: "stored-before" } },
    };
    render(<ProfilePage />);
    expect(await screen.findByLabelText("First name")).toHaveValue("Ada");
    await fillBasics();
    expect(screen.queryByLabelText(/social security/i)).not.toBeInTheDocument();
    press("Next: goals");
    await waitFor(() => expect(mockPush).toHaveBeenCalled());
    expect(JSON.stringify(calls)).not.toContain("stored-before");
  });

  it("keeps the answers on screen when saving fails, and submits once per try", async () => {
    failing.add("PATCH /api/profile");
    render(<ProfilePage />);
    await fillBasics();
    const next = screen.getByRole("button", { name: "Next: goals" });
    fireEvent.click(next);
    fireEvent.click(next);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /couldn't save your profile/i,
    );
    expect(callsTo("PATCH /api/profile")).toHaveLength(1);
    expect(mockPush).not.toHaveBeenCalled();
    press("Back");
    expect(screen.getByLabelText("First name")).toHaveValue("Ada");
  });

  it("does not show a blank form when saved answers fail to load", async () => {
    failing.add(`GET ${PROGRESS}`);
    render(<ProfilePage />);
    expect(screen.getByRole("status")).toHaveTextContent(/loading/i);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /couldn't load your saved answers/i,
    );
    expect(screen.queryByLabelText("First name")).not.toBeInTheDocument();
    failing.clear();
    press("Try again");
    expect(await screen.findByLabelText("First name")).toBeInTheDocument();
  });

  it("saves typing when the user leaves before the autosave", async () => {
    const { unmount } = render(<ProfilePage />);
    await screen.findByLabelText("First name");
    type("First name", "Grace");
    unmount();
    await waitFor(() =>
      expect(lastSave()?.form_data.step_2.firstName).toBe("Grace"),
    );
    expect(lastSave()?.completed_steps).toEqual([]);
  });

  it("autosaves after a pause", async () => {
    render(<ProfilePage />);
    await screen.findByLabelText("First name");
    type("First name", "Grace");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1100));
    });
    expect(lastSave()?.form_data.step_2.firstName).toBe("Grace");
  });
});

describe("Goals", () => {
  it("needs a goal, says so, and keeps other steps' answers", async () => {
    saved = {
      current_step: 3,
      completed_steps: [2],
      form_data: { step_2: { firstName: "Ada" }, stray: "ignored" },
    };
    render(<GoalsPage />);
    await screen.findByRole("button", { name: /Buy a home/ });
    press("Next: connect");
    expect(screen.getByRole("alert")).toHaveTextContent(/at least one goal/i);

    press(/Budget better/);
    expect(
      screen.getByRole("button", { name: /Budget better/ }),
    ).toHaveAttribute("aria-pressed", "true");
    // Credit questions are only for credit goals.
    expect(screen.queryByText(/score range now/i)).not.toBeInTheDocument();
    press("Next: connect");
    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith("/onboarding/connect"),
    );
    expect(lastSave()).toMatchObject({
      current_step: 4,
      completed_steps: [2, 3],
      form_data: {
        step_2: { firstName: "Ada" },
        step_3: { selectedGoals: ["budget_better"] },
      },
    });
  });

  it("asks credit questions for a credit goal, with an I don't know answer", async () => {
    render(<GoalsPage />);
    fireEvent.click(await screen.findByRole("button", { name: /Buy a home/ }));
    press(/I don't know/);
    expect(
      screen.getByRole("button", { name: /I don't know/ }),
    ).toHaveAttribute("aria-pressed", "true");
    press(/Below 580/);
    fireEvent.click(
      within(
        screen.getByRole("group", { name: "What range are you aiming for?" }),
      ).getByRole("button", { name: /740-799/ }),
    );
    press("6 months");
    expect(
      screen.getByRole("heading", { name: "What you told us" }),
    ).toBeInTheDocument();
    press("6 months");
    expect(screen.queryByText(/check in after/)).not.toBeInTheDocument();
  });

  it("filters, clears a goal and restores saved answers", async () => {
    saved = {
      current_step: 3,
      completed_steps: [],
      form_data: {
        step_3: { selectedGoals: ["pay_off_debt", "gone"], timeframe: "3_months" },
      },
    };
    render(<GoalsPage />);
    expect(
      await screen.findByRole("button", { name: /Pay off debt/ }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "3 months" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    press("Debt");
    expect(
      screen.queryByRole("button", { name: /Buy a home/ }),
    ).not.toBeInTheDocument();
    press(/Pay off debt/);
    expect(screen.getByText("0 selected")).toBeInTheDocument();
  });

  it("stays on the page when the save fails", async () => {
    render(<GoalsPage />);
    fireEvent.click(await screen.findByRole("button", { name: /Buy a car/ }));
    failing.add(`POST ${PROGRESS}`);
    press("Next: connect");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /couldn't save your answers/i,
    );
    expect(mockPush).not.toHaveBeenCalled();
    failing.clear();
    press("Next: connect");
    await waitFor(() => expect(mockPush).toHaveBeenCalled());
  });
});

describe("Connect", () => {
  const mockPlaid = jest.mocked(connectBankWithPlaid);

  function fillPayday(date: string) {
    press("Every 2 weeks");
    type("Next payday", date);
    type("Where it comes from", "Main job");
    type("Amount after tax ($)", "1200.50");
  }

  it("can be passed with nothing connected", async () => {
    render(<ConnectPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Continue" }));
    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith("/onboarding/complete"),
    );
    expect(callsTo("POST /api/financial/income")).toHaveLength(0);
  });

  it("says credit reports are not available and offers a letter draft", async () => {
    render(<ConnectPage />);
    expect(await screen.findByRole("link", { name: "draft a dispute letter" })).toHaveAttribute(
      "href",
      "/disputes/new",
    );
    expect(
      screen.getByText(/can't get or read credit reports yet/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /experian|equifax|transunion/i }),
    ).not.toBeInTheDocument();
  });

  it("shows the bank Plaid returned", async () => {
    mockPlaid.mockResolvedValue({
      institutionName: "Test Bank",
      mask: "4321",
      accountCount: 1,
    });
    render(<ConnectPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Connect a bank" }));
    expect(await screen.findByText(/Connected: Test Bank/)).toHaveTextContent(
      "ending in 4321",
    );
  });

  it("reports a failed bank link but not a cancelled one", async () => {
    mockPlaid.mockRejectedValueOnce(new PlaidLinkCancelled());
    render(<ConnectPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Connect a bank" }));
    await screen.findByRole("button", { name: "Connect a bank" });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    mockPlaid.mockRejectedValueOnce(new Error("Bank is offline"));
    press("Connect a bank");
    expect(await screen.findByRole("alert")).toHaveTextContent("Bank is offline");
  });

  it("creates the income source once, even when the step save has to be retried", async () => {
    render(<ConnectPage />);
    await screen.findByRole("button", { name: "Continue" });
    fillPayday("2099-01-08");
    failing.add(`POST ${PROGRESS}`);
    press("Continue");
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByText(/Next payday: Thursday, January 8/)).toBeInTheDocument();
    failing.clear();
    press("Continue");
    await waitFor(() => expect(mockPush).toHaveBeenCalled());
    const created = callsTo("POST /api/financial/income");
    expect(created).toHaveLength(1);
    expect(created[0].body).toEqual({
      name: "Main job",
      amount: 1200.5,
      frequency: "biweekly",
      nextPayDate: "2099-01-08T12:00:00.000Z",
    });
    expect(lastSave()?.form_data.step_4.paydaySaved).toBe(true);
  });

  it("does not drop a payday that is unfinished, zero, past or unsaved", async () => {
    render(<ConnectPage />);
    await screen.findByRole("button", { name: "Continue" });
    press("Weekly");
    press("Continue");
    expect(screen.getByRole("alert")).toHaveTextContent(/every payday field/i);
    fillPayday("2099-01-08");
    type("Amount after tax ($)", "0");
    press("Continue");
    expect(screen.getByRole("alert")).toHaveTextContent(/above zero/i);
    type("Amount after tax ($)", "1200");
    type("Next payday", "2001-01-01");
    press("Continue");
    expect(screen.getByRole("alert")).toHaveTextContent(/today or later/i);
    type("Next payday", "2099-01-08");
    failing.add("POST /api/financial/income");
    press("Continue");
    expect(await screen.findByRole("alert")).toHaveTextContent(/payday/i);
    expect(mockPush).not.toHaveBeenCalled();
    press("Clear payday");
    expect(screen.getByLabelText("Next payday")).toHaveValue("");
  });

  it("restores a linked bank", async () => {
    saved = {
      form_data: { step_4: { bankInfo: { name: "Old Bank" } } },
    };
    render(<ConnectPage />);
    expect(await screen.findByText(/Connected: Old Bank/)).toBeInTheDocument();
  });
});

describe("Finish", () => {
  it("records completion and shows only what the user gave us", async () => {
    saved = {
      current_step: 5,
      completed_steps: [2, 3, 4],
      form_data: {
        step_3: { selectedGoals: ["buy_home", "budget_better"], currentScore: "670_739" },
        step_4: { nextPayDate: "2099-01-08", paydaySaved: true },
      },
    };
    const { container } = render(<CompletePage />);
    expect(
      await screen.findByText("You picked: buy a home, budget better."),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(callsTo("POST /api/onboarding/complete")).toHaveLength(1),
    );
    expect(screen.getByText(/Thursday, January 8/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open: Set a Budget" })).toHaveAttribute(
      "href",
      "/financial/budget",
    );
    expect(container).not.toHaveTextContent(
      /analyz|grade|out of 100|vitality score|one click/i,
    );
  });

  it("offers a retry when completion was not recorded", async () => {
    failing.add("POST /api/onboarding/complete");
    render(<CompletePage />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /couldn't record that you finished setup/i,
    );
    expect(screen.getByText(/haven't picked any goals/i)).toBeInTheDocument();
    failing.clear();
    press("Try again");
    await waitFor(() =>
      expect(screen.queryByRole("alert")).not.toBeInTheDocument(),
    );
  });

  it("carries the plan picked before signup to checkout", async () => {
    rememberIntendedPlan("pro");
    render(<CompletePage />);
    expect(
      await screen.findByRole("link", { name: "Continue to checkout" }),
    ).toHaveAttribute("href", "/billing/subscription?plan=pro");
  });
});
