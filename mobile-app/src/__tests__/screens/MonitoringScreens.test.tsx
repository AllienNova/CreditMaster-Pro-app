/**
 * Monitoring screens. They claimed round-the-clock monitoring, kept toggles
 * that saved nothing, and offered a delete with no route behind it.
 */

import React from "react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { router } from "expo-router";
import MonitoringScreen from "../../../app/monitoring/index";
import BureausScreen from "../../../app/monitoring/bureaus";
import SettingsScreen from "../../../app/monitoring/settings";
import AlertsScreen from "../../../app/monitoring/alerts";
import AlertDetailScreen from "../../../app/monitoring/alerts/[id]";
import IdentityScreen from "../../../app/identity/index";

// RN's RefreshControl resolves undefined under this jest setup.
jest.mock(
  "react-native/Libraries/Components/RefreshControl/RefreshControl",
  () => "RefreshControl",
);

let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => mockParams,
}));

let mockStore: Record<string, unknown> = {};
jest.mock("../../store/creditStore", () => ({
  useCreditStore: (selector?: (state: unknown) => unknown) =>
    selector ? selector(mockStore) : mockStore,
}));

const SETTINGS = {
  experianEnabled: true,
  equifaxEnabled: false,
  transunionEnabled: true,
  alertPreferences: {
    scoreChanges: true,
    newAccounts: true,
    inquiries: true,
    addressChanges: true,
    fraudAlerts: true,
    emailNotifications: false,
    smsNotifications: false,
  },
  scoreChangeThreshold: 5,
};
const STATUS = {
  connections: [
    {
      bureau: "experian",
      connected: true,
      last_pull_date: "2026-12-01",
      last_score: 712,
    },
    {
      bureau: "equifax",
      connected: true,
      last_pull_date: null,
      last_score: null,
    },
    {
      bureau: "transunion",
      connected: false,
      last_pull_date: null,
      last_score: null,
    },
  ],
  settings: SETTINGS,
};
const alert = (over: Record<string, unknown> = {}) => ({
  id: "a1",
  type: "inquiry",
  sourceType: "new_inquiry",
  severity: "high",
  title: "New hard inquiry",
  description: "A company checked your credit.",
  bureau: "experian",
  createdAt: "2026-12-02",
  acknowledged: false,
  ...over,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = { id: "a1" };
  mockStore = {
    monitoringStatus: STATUS,
    monitoringError: null,
    alerts: [],
    unreadAlertCount: 0,
    isLoadingAlerts: false,
    alertError: null,
    fetchMonitoringStatus: jest.fn().mockResolvedValue(undefined),
    fetchAlerts: jest.fn().mockResolvedValue(undefined),
    acknowledgeAlert: jest.fn().mockResolvedValue(true),
    acknowledgeAllAlerts: jest.fn().mockResolvedValue(true),
    saveMonitoringSettings: jest.fn().mockResolvedValue(true),
  };
});

describe("monitoring home", () => {
  it("shows each connection in words and claims no constant watch", () => {
    render(<MonitoringScreen />);
    expect(
      screen.getByLabelText("Experian: Connected, last read Dec 1, 2026"),
    ).toBeTruthy();
    expect(
      screen.getByLabelText("Equifax: Connected, not read yet"),
    ).toBeTruthy();
    expect(screen.getByLabelText("TransUnion: Not connected")).toBeTruthy();
    expect(screen.queryByText(/24\/7|protected|active/i)).toBeNull();
    expect(screen.getByText(/does not mean nothing changed/)).toBeTruthy();
  });

  it("shows the three latest alerts with the importance in words", () => {
    mockStore.alerts = ["a", "b", "c", "d"].map((id) =>
      alert({ id, title: `Alert ${id}` }),
    );
    mockStore.unreadAlertCount = 4;
    render(<MonitoringScreen />);
    expect(screen.getByText("4 not read")).toBeTruthy();
    expect(screen.queryByText("Alert d")).toBeNull();
    fireEvent.press(
      screen.getByLabelText(
        "New. Alert a. New inquiry. Experian. Dec 2, 2026. High importance",
      ),
    );
    expect(router.push).toHaveBeenCalledWith("/monitoring/alerts/a");
    fireEvent.press(screen.getByText("All alerts"));
    fireEvent.press(screen.getByText("Monitoring settings"));
    fireEvent.press(screen.getByText("Protect your identity"));
    expect(router.push).toHaveBeenLastCalledWith("/identity");
  });

  it("loads, then reports each failure with its own retry", async () => {
    mockStore = { ...mockStore, monitoringStatus: null, isLoadingAlerts: true };
    const { rerender } = render(<MonitoringScreen />);
    expect(screen.getByText("Loading your connections...")).toBeTruthy();
    expect(screen.getByText("Loading your alerts...")).toBeTruthy();

    mockStore = {
      ...mockStore,
      monitoringError: "No status",
      alertError: "No alerts",
    };
    rerender(<MonitoringScreen />);
    expect(screen.getByText("No status")).toBeTruthy();
    screen
      .getAllByText("Try again")
      .forEach((button) => fireEvent.press(button));
    expect(mockStore.fetchMonitoringStatus).toHaveBeenCalledTimes(2);
    expect(mockStore.fetchAlerts).toHaveBeenCalledTimes(2);
  });
});

describe("bureau connections", () => {
  it("sends changes to connected accounts", () => {
    render(<BureausScreen />);
    fireEvent.press(screen.getByText("Connected accounts"));
    expect(router.push).toHaveBeenCalledWith("/settings/connected-accounts");
  });

  it("says when no bureau is connected, loading, or failed", () => {
    mockStore.monitoringStatus = { ...STATUS, connections: [] };
    const { rerender } = render(<BureausScreen />);
    expect(screen.getByText("No credit bureau is connected.")).toBeTruthy();
    mockStore = { ...mockStore, monitoringStatus: null };
    rerender(<BureausScreen />);
    expect(screen.getByTestId("bureaus-loading")).toBeTruthy();
    mockStore = { ...mockStore, monitoringError: "Network down" };
    rerender(<BureausScreen />);
    fireEvent.press(screen.getByText("Try again"));
    expect(mockStore.fetchMonitoringStatus).toHaveBeenCalledTimes(2);
  });
});

describe("monitoring settings", () => {
  it("saves the whole set, and says it is saved only once the server took it", async () => {
    render(<SettingsScreen />);
    fireEvent(screen.getByLabelText("Equifax"), "valueChange", true);
    fireEvent(screen.getByLabelText("Email"), "valueChange", true);
    expect(screen.queryByText("Your settings are saved.")).toBeNull();
    fireEvent.press(screen.getByText("Save settings"));
    expect(await screen.findByText("Your settings are saved.")).toBeTruthy();
    expect(mockStore.saveMonitoringSettings).toHaveBeenCalledWith({
      ...SETTINGS,
      equifaxEnabled: true,
      alertPreferences: {
        ...SETTINGS.alertPreferences,
        emailNotifications: true,
      },
    });
  });

  it("says so when the save fails, and promises no email or text", async () => {
    mockStore.saveMonitoringSettings = jest.fn().mockResolvedValue(false);
    render(<SettingsScreen />);
    expect(screen.getByText(/shown only in the app for now/)).toBeTruthy();
    fireEvent.press(screen.getByText("Save settings"));
    expect(
      await screen.findByText(/could not save your settings/),
    ).toBeTruthy();
    expect(screen.queryByText("Your settings are saved.")).toBeNull();
  });

  it("shows no switches until the saved settings are known", () => {
    mockStore.monitoringStatus = null;
    const { rerender } = render(<SettingsScreen />);
    expect(screen.getByText("Loading your settings...")).toBeTruthy();
    mockStore = { ...mockStore, monitoringError: "Network down" };
    rerender(<SettingsScreen />);
    expect(screen.getByText("Network down")).toBeTruthy();
    expect(screen.queryByText("Save settings")).toBeNull();
  });
});

describe("alerts", () => {
  it("filters by what is new or important", () => {
    mockStore.alerts = [
      alert(),
      alert({
        id: "a2",
        title: "Old one",
        severity: "low",
        acknowledged: true,
      }),
    ];
    render(<AlertsScreen />);
    fireEvent.press(screen.getByLabelText("New"));
    expect(screen.queryByText("Old one")).toBeNull();
    fireEvent.press(screen.getByLabelText("High importance"));
    expect(screen.getByText("New hard inquiry")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("All"));
    expect(screen.getByText("Old one")).toBeTruthy();
  });

  it("says when a filter matches nothing", () => {
    mockStore.alerts = [alert({ severity: "low", acknowledged: true })];
    render(<AlertsScreen />);
    fireEvent.press(screen.getByLabelText("New"));
    expect(screen.getByText("No alerts match this.")).toBeTruthy();
    expect(screen.queryByText("Mark all as read")).toBeNull();
  });

  it("reports when marking all as read did not work", async () => {
    mockStore.alerts = [alert()];
    mockStore.acknowledgeAllAlerts = jest.fn().mockResolvedValue(false);
    render(<AlertsScreen />);
    fireEvent.press(screen.getByText("Mark all as read"));
    expect(
      await screen.findByText("We could not mark your alerts as read."),
    ).toBeTruthy();
  });

  it("has separate loading, empty and error states", () => {
    mockStore.isLoadingAlerts = true;
    const { rerender } = render(<AlertsScreen />);
    expect(screen.getByTestId("alerts-loading")).toBeTruthy();
    mockStore = { ...mockStore, isLoadingAlerts: false };
    rerender(<AlertsScreen />);
    expect(screen.getByTestId("alerts-empty")).toBeTruthy();
    mockStore = { ...mockStore, alertError: "Network down" };
    rerender(<AlertsScreen />);
    fireEvent.press(screen.getByText("Try again"));
    expect(mockStore.fetchAlerts).toHaveBeenCalledTimes(2);
  });
});

describe("one alert", () => {
  it("shows what is recorded and where to go, with no delete", async () => {
    mockStore.alerts = [alert()];
    render(<AlertDetailScreen />);
    expect(mockStore.fetchAlerts).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Importance: High importance")).toBeTruthy();
    expect(screen.queryByText(/delete/i)).toBeNull();
    fireEvent.press(screen.getByText("See your inquiries"));
    expect(router.push).toHaveBeenCalledWith("/credit-repair/inquiries");
    fireEvent.press(screen.getByText("Get help"));
    fireEvent.press(screen.getByText("Mark as read"));
    await waitFor(() =>
      expect(mockStore.acknowledgeAlert).toHaveBeenCalledWith("a1"),
    );
  });

  it("keeps the alert new and says so when marking it fails", async () => {
    mockStore.alerts = [
      alert({ sourceType: undefined, bureau: undefined, createdAt: "" }),
    ];
    mockStore.acknowledgeAlert = jest.fn().mockResolvedValue(false);
    render(<AlertDetailScreen />);
    expect(screen.getByLabelText("Type: New inquiry")).toBeTruthy();
    expect(screen.getByLabelText("Bureau: Not recorded")).toBeTruthy();
    fireEvent.press(screen.getByText("Mark as read"));
    expect(
      await screen.findByText("We could not mark this alert as read."),
    ).toBeTruthy();
    expect(screen.getByLabelText("Status: New")).toBeTruthy();
  });

  it("offers nothing to mark on an alert already read", () => {
    mockStore.alerts = [alert({ acknowledged: true })];
    render(<AlertDetailScreen />);
    expect(screen.getByLabelText("Status: Read")).toBeTruthy();
    expect(screen.queryByText("Mark as read")).toBeNull();
  });

  it("looks for an alert it does not have before saying it is missing", async () => {
    render(<AlertDetailScreen />);
    expect(screen.getByText("Loading the alert...")).toBeTruthy();
    expect(
      await screen.findByText("We could not find that alert"),
    ).toBeTruthy();
    fireEvent.press(screen.getByText("See all alerts"));
    expect(router.replace).toHaveBeenCalledWith("/monitoring/alerts");
  });

  it("does not call a failed read a missing alert", async () => {
    mockStore.alertError = "Network down";
    render(<AlertDetailScreen />);
    fireEvent.press(await screen.findByText("Try again"));
    await waitFor(() => expect(mockStore.fetchAlerts).toHaveBeenCalledTimes(2));
    expect(screen.queryByText("We could not find that alert")).toBeNull();
  });
});

describe("identity", () => {
  it("says monitoring is not active and shows no risk score or breach", () => {
    render(<IdentityScreen />);
    expect(screen.getByText(/We do not scan the dark web/)).toBeTruthy();
    expect(screen.queryByText(/breach|risk score|protected/i)).toBeNull();
    fireEvent.press(screen.getByText("Freeze your credit"));
    fireEvent.press(screen.getByText("Report identity theft"));
    fireEvent.press(screen.getByText("Check your inquiries"));
    expect((router.push as jest.Mock).mock.calls.flat()).toEqual([
      "/credit-builder/freeze",
      "/credit-builder/identity-theft",
      "/credit-repair/inquiries",
    ]);
  });
});
