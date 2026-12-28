/**
 * The onboarding wizard must actually persist what the user enters.
 *
 * Before this, all three data-collecting screens held their answers in local
 * useState and wrote them nowhere. useOnboardingProgress existed and was
 * correct, but nothing in the app imported it — so closing the app or losing
 * the session lost every answer and put the user back on step 1.
 *
 * These assert the wiring at the screen level, because a correct hook that no
 * screen calls is exactly the bug that was here. They also pin what connect.tsx
 * offers: the real bank link, and no credit bureau connection, which Fynvita
 * cannot make.
 */

import React from "react";
import { Alert } from "react-native";
import { act, render, fireEvent, waitFor } from "@testing-library/react-native";

const mockCompleteStep = jest.fn();
const mockConnectBureau = jest.fn();
const mockUpdateProfile = jest.fn();
const mockPush = jest.fn();
const mockBack = jest.fn();

jest.mock("expo-router", () => ({
  router: { push: (...a: unknown[]) => mockPush(...a), back: () => mockBack() },
}));

let mockFormData: Record<string, unknown>;
jest.mock("../../hooks/useOnboardingProgress", () => ({
  useOnboardingProgress: () => ({
    progress: {
      current_step: 1,
      completed_steps: [],
      form_data: mockFormData,
      last_updated: "",
    },
    loading: false,
    saving: false,
    error: null,
    isOnline: true,
    updateProgress: jest.fn(),
    completeStep: (...a: unknown[]) => mockCompleteStep(...a),
    save: jest.fn(),
  }),
}));

let mockUser: Record<string, string> | null;
jest.mock("../../store/authStore", () => ({
  useAuthStore: () => ({
    user: mockUser,
    updateProfile: (...a: unknown[]) => mockUpdateProfile(...a),
  }),
}));

jest.mock("../../services/api/credit", () => ({
  creditMonitoringApi: {
    connectBureau: (...a: unknown[]) => mockConnectBureau(...a),
  },
}));

// The real component opens a WebView; only its presence matters here.
const mockOpen = jest.fn();
jest.mock("../../utils/openExternalUrl", () => ({
  openExternalUrl: (...a: unknown[]) => mockOpen(...a),
}));

jest.mock("../../components/PlaidHostedLink", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    PlaidHostedLink: (props: Record<string, unknown>) => (
      <Text testID="plaid-hosted-link" {...props}>
        Plaid
      </Text>
    ),
  };
});

import ProfileScreen from "../../../app/onboarding/profile";
import GoalsScreen from "../../../app/onboarding/goals";
import ConnectScreen from "../../../app/onboarding/connect";

describe("onboarding persistence", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUser = { id: "user-1", firstName: "", lastName: "" };
    mockFormData = {};
    mockCompleteStep.mockResolvedValue(true);
    mockUpdateProfile.mockResolvedValue(undefined);
    mockConnectBureau.mockResolvedValue({ success: true, data: {} });
  });

  describe("profile screen", () => {
    it("saves the typed answers as step 1 before moving on", async () => {
      const { getByPlaceholderText, getByText } = render(<ProfileScreen />);

      fireEvent.changeText(getByPlaceholderText(/first name/i), "Ada");
      fireEvent.changeText(getByPlaceholderText(/last name/i), "Lovelace");
      fireEvent.press(getByText(/continue/i));

      await waitFor(() =>
        expect(mockCompleteStep).toHaveBeenCalledWith(1, {
          profile: expect.objectContaining({
            firstName: "Ada",
            lastName: "Lovelace",
          }),
        }),
      );
    });

    it("records the answers, says so and stays put when the profile write fails", async () => {
      // It used to move on: the failure was never shown, and the name every
      // letter is signed with was never saved.
      mockUpdateProfile.mockRejectedValueOnce(new Error("network"));
      const { getByPlaceholderText, getByText, getByDisplayValue, findByRole } =
        render(<ProfileScreen />);

      fireEvent.changeText(getByPlaceholderText(/first name/i), "Ada");
      fireEvent.changeText(getByPlaceholderText(/last name/i), "Lovelace");
      fireEvent.press(getByText(/continue/i));

      await findByRole("alert");
      expect(mockCompleteStep).toHaveBeenCalled();
      expect(mockPush).not.toHaveBeenCalled();
      expect(getByDisplayValue("Ada")).toBeTruthy();

      fireEvent.press(getByText(/continue/i));
      await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/onboarding/goals"));
    });

    it("never asks for a Social Security number", () => {
      const { queryByLabelText, queryByPlaceholderText } = render(<ProfileScreen />);
      expect(queryByLabelText(/social security|ssn/i)).toBeNull();
      expect(queryByPlaceholderText(/social|ssn|xxx-xx/i)).toBeNull();
    });

    // A blank phone sent with Continue cleared the one on file.
    it("starts from the name and phone the account already holds", async () => {
      mockUser = { id: "user-1", name: "Ada King Lovelace", phone: "+15550100" };
      const { getByText } = render(<ProfileScreen />);
      fireEvent.press(getByText(/continue/i));
      await waitFor(() =>
        expect(mockUpdateProfile).toHaveBeenCalledWith({
          firstName: "Ada",
          lastName: "King Lovelace",
          phone: "+15550100",
          dateOfBirth: "",
        }),
      );
    });

    it("restores the answers of an earlier run", () => {
      mockFormData = {
        profile: { firstName: "Grace", lastName: "Hopper", phone: "555", dateOfBirth: "12091990" },
      };
      const { getByDisplayValue } = render(<ProfileScreen />);
      for (const value of ["Grace", "Hopper", "555", "12/09/1990"]) {
        expect(getByDisplayValue(value)).toBeTruthy();
      }
    });

    it("sends nothing while the birth date is wrong", () => {
      mockUser = { id: "user-1", name: "Ada Lovelace" };
      const { getByText, getByPlaceholderText, queryByText } = render(<ProfileScreen />);
      fireEvent.changeText(getByPlaceholderText("MM/DD/YYYY"), "02311990");
      fireEvent.press(getByText(/continue/i));
      expect(getByText(/date does not exist/)).toBeTruthy();
      expect(mockUpdateProfile).not.toHaveBeenCalled();

      fireEvent.changeText(getByPlaceholderText("MM/DD/YYYY"), "02281990");
      expect(queryByText(/date does not exist/)).toBeNull();
    });

    it("sends one request however often Continue is pressed", async () => {
      mockUser = { id: "user-1", name: "Ada Lovelace" };
      let finish: () => void = () => undefined;
      mockUpdateProfile.mockReturnValue(new Promise<void>((done) => (finish = done)));
      const { getByLabelText } = render(<ProfileScreen />);
      const button = getByLabelText("Continue");
      fireEvent.press(button);
      fireEvent.press(button);
      expect(getByLabelText("Saving").props.accessibilityState).toEqual({
        disabled: true,
        busy: true,
      });
      await act(async () => finish());
      expect(mockUpdateProfile).toHaveBeenCalledTimes(1);
    });

    it("can be skipped, and left", () => {
      const { getByLabelText } = render(<ProfileScreen />);
      fireEvent.press(getByLabelText("Skip this step"));
      expect(mockPush).toHaveBeenCalledWith("/onboarding/goals");
      fireEvent.press(getByLabelText("Go back"));
      expect(mockBack).toHaveBeenCalled();
    });
  });

  describe("goals screen", () => {
    it("saves the selected goals as step 2", async () => {
      const { getByText } = render(<GoalsScreen />);

      fireEvent.press(getByText("Improve My Credit Score"));
      fireEvent.press(getByText(/continue/i));

      await waitFor(() =>
        expect(mockCompleteStep).toHaveBeenCalledWith(2, {
          goals: ["improve_score"],
        }),
      );
    });

    it("keeps the choices on the page when saving them fails", async () => {
      mockUpdateProfile.mockRejectedValue(new Error("network"));
      const { getByText, getByRole, findByRole } = render(<GoalsScreen />);
      fireEvent.press(getByText("Reduce Debt"));
      fireEvent.press(getByText(/continue/i));
      await findByRole("alert");
      expect(mockPush).not.toHaveBeenCalled();
      expect(
        getByRole("checkbox", { name: /^Reduce Debt/ }).props.accessibilityState.checked,
      ).toBe(true);
    });

    it("restores earlier picks, lets one be taken off, and can be skipped", () => {
      mockFormData = { goals: ["reduce_debt", 7] };
      const { getByText, getByLabelText } = render(<GoalsScreen />);
      expect(getByText("1 goal selected")).toBeTruthy();
      fireEvent.press(getByText("Reduce Debt"));
      expect(getByText("0 goals selected")).toBeTruthy();
      expect(getByLabelText("Continue").props.accessibilityState.disabled).toBe(true);
      fireEvent.press(getByLabelText("Skip this step"));
      expect(mockPush).toHaveBeenCalledWith("/onboarding/connect");
      fireEvent.press(getByLabelText("Go back"));
      expect(mockBack).toHaveBeenCalled();
    });
  });

  describe("connect screen", () => {
    let alert: jest.SpyInstance;
    beforeEach(() => {
      alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
      mockOpen.mockResolvedValue(true);
    });

    it("offers no credit bureau connection, because there is none to make", () => {
      const { queryByText, getByText } = render(<ConnectScreen />);
      expect(queryByText(/^connect$/i)).toBeNull();
      expect(queryByText(/Experian|Equifax|TransUnion/)).toBeNull();
      expect(getByText(/can't get or read credit reports yet/)).toBeTruthy();
      expect(mockConnectBureau).not.toHaveBeenCalled();
    });

    it("opens the official free report site, and says so when it cannot", async () => {
      const { getByRole } = render(<ConnectScreen />);
      const link = getByRole("link", { name: "Get your free credit reports" });
      fireEvent.press(link);
      expect(mockOpen).toHaveBeenCalledWith("https://www.annualcreditreport.com");

      mockOpen.mockRejectedValueOnce(new Error("no browser"));
      fireEvent.press(link);
      await waitFor(() =>
        expect(alert).toHaveBeenCalledWith("Could not open your browser", expect.any(String)),
      );
    });

    it("renders the real Plaid component rather than a fake bank button", () => {
      const { getByTestId } = render(<ConnectScreen />);
      expect(getByTestId("plaid-hosted-link").props.userId).toBe("user-1");
    });

    it("offers no bank link without a signed-in user", () => {
      mockUser = null;
      const { queryByTestId } = render(<ConnectScreen />);
      expect(queryByTestId("plaid-hosted-link")).toBeNull();
    });

    it("saves an unlinked bank as step 3, then moves on", async () => {
      const { getByText } = render(<ConnectScreen />);
      fireEvent.press(getByText(/continue/i));
      await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/onboarding/complete"));
      expect(mockCompleteStep).toHaveBeenCalledWith(3, { bankConnected: false });
    });

    it("says a bank is linked only after the link succeeds", async () => {
      const { getByText, getByTestId, queryByText } = render(<ConnectScreen />);
      expect(queryByText("Bank linked")).toBeNull();
      act(() => getByTestId("plaid-hosted-link").props.onSuccess());
      expect(getByText("Bank linked")).toBeTruthy();

      fireEvent.press(getByText(/continue/i));
      await waitFor(() =>
        expect(mockCompleteStep).toHaveBeenCalledWith(3, { bankConnected: true }),
      );
    });

    it("explains a failed link, and says nothing when the user closed it", () => {
      const { getByTestId, queryByText } = render(<ConnectScreen />);
      const { onExit } = getByTestId("plaid-hosted-link").props;
      act(() => onExit());
      expect(alert).not.toHaveBeenCalled();
      act(() => onExit("INSTITUTION_DOWN"));
      expect(alert).toHaveBeenCalledWith("Could not link your bank", expect.any(String));
      expect(queryByText("Bank linked")).toBeNull();
    });

    it("asks before skipping", () => {
      const { getByLabelText } = render(<ConnectScreen />);
      fireEvent.press(getByLabelText("Skip this step"));
      expect(mockPush).not.toHaveBeenCalled();
      alert.mock.calls[0][2][1].onPress();
      expect(mockPush).toHaveBeenCalledWith("/onboarding/complete");
      fireEvent.press(getByLabelText("Go back"));
      expect(mockBack).toHaveBeenCalled();
    });
  });
});
