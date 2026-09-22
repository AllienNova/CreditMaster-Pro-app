/**
 * Push toggle — "unavailable" is not the same as "you blocked it".
 *
 * `/api/notifications/push/vapid-key` answers 503 when the deployment has no
 * key. The hook swallowed that, so the toggle went on offering to enable
 * notifications, and a user who clicked learned only then that the service was
 * never configured. Worse, when the browser had also defaulted the permission
 * to denied — which headless Chromium does — the only thing on screen was
 * "Notifications blocked. Please enable notifications in your browser
 * settings", sending the user after a problem they cannot fix.
 *
 * The server-side state is now checked first and stated as a server-side state.
 */

import { render, screen, cleanup } from "@testing-library/react";
import "@testing-library/jest-dom";

import PushNotificationToggle from "../PushNotificationToggle";

const hookState = {
  isSupported: true,
  isConfigured: null as boolean | null,
  permission: "default" as string,
  isSubscribed: false,
  isLoading: false,
  error: null as string | null,
  requestPermission: jest.fn(),
  subscribe: jest.fn(),
  unsubscribe: jest.fn(),
  checkSubscription: jest.fn(),
};

jest.mock("@/hooks/useWebPushNotifications", () => ({
  __esModule: true,
  useWebPushNotifications: () => hookState,
  default: () => hookState,
}));

function setState(over: Partial<typeof hookState>) {
  Object.assign(hookState, over);
}

const UNAVAILABLE = /Push notifications are unavailable/i;
const BLOCKED = /Notifications blocked/i;

describe("PushNotificationToggle", () => {
  beforeEach(() => {
    setState({
      isSupported: true,
      isConfigured: true,
      permission: "default",
      isSubscribed: false,
      error: null,
    });
  });

  afterEach(cleanup);

  it("says the service is unavailable when the server has no key", () => {
    setState({ isConfigured: false });

    render(<PushNotificationToggle />);

    expect(screen.getByText(UNAVAILABLE)).toBeInTheDocument();
    expect(
      screen.getByText(/not something you can change here/i),
    ).toBeInTheDocument();
  });

  it("does not blame the browser when the server is the problem", () => {
    // Both are true at once in headless Chromium: permission defaults to denied
    // AND no key is configured. The server-side fact wins, because it is the
    // one the user cannot act on.
    setState({ isConfigured: false, permission: "denied" });

    render(<PushNotificationToggle />);

    expect(screen.getByText(UNAVAILABLE)).toBeInTheDocument();
    expect(screen.queryByText(BLOCKED)).not.toBeInTheDocument();
  });

  it("still blames the browser when the browser really is the problem", () => {
    setState({ isConfigured: true, permission: "denied" });

    render(<PushNotificationToggle />);

    expect(screen.getByText(BLOCKED)).toBeInTheDocument();
    expect(screen.queryByText(UNAVAILABLE)).not.toBeInTheDocument();
  });

  it("holds rather than flashing unavailable before the check settles", () => {
    setState({ isConfigured: null });

    render(<PushNotificationToggle />);

    expect(screen.queryByText(UNAVAILABLE)).not.toBeInTheDocument();
  });

  it("reports an unsupported browser as unsupported", () => {
    setState({ isSupported: false, isConfigured: null });

    render(<PushNotificationToggle />);

    expect(
      screen.getByText(/Push notifications not supported/i),
    ).toBeInTheDocument();
  });

  it("offers the control when the browser and the server are both ready", () => {
    render(<PushNotificationToggle />);

    expect(screen.queryByText(UNAVAILABLE)).not.toBeInTheDocument();
    expect(screen.queryByText(BLOCKED)).not.toBeInTheDocument();
    expect(screen.getByText(/Push Notifications/i)).toBeInTheDocument();
  });
});
