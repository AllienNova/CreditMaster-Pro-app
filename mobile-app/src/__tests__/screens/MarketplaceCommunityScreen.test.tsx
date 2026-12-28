/**
 * marketplace/community. It used to show "You're on the list!" after a tap that
 * sent nothing, and a waitlist count nobody counted.
 */
import React from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";

jest.mock("../../services/api/marketplace", () => ({
  __esModule: true,
  default: { getChallenges: jest.fn(), joinChallenge: jest.fn() },
}));

import marketplaceApi from "../../services/api/marketplace";
import CommunityScreen from "../../../app/marketplace/community";

const list = marketplaceApi.getChallenges as jest.Mock;
const join = marketplaceApi.joinChallenge as jest.Mock;

const challenge = (over: Record<string, unknown> = {}) => ({
  id: "c1",
  name: "No-spend week",
  description: "Spend nothing extra",
  type: "no_spend",
  status: "active",
  startDate: null,
  endDate: "2027-01-31T00:00:00Z",
  goalValue: 7,
  goalUnit: "days",
  participants: 3,
  xpReward: 50,
  userJoined: false,
  userProgress: null,
  ...over,
});
const serve = (...rows: unknown[]) =>
  list.mockResolvedValue({ success: true, data: rows });
const pressJoin = async () =>
  fireEvent.press(
    await screen.findByRole("button", { name: "Join challenge: No-spend week" }),
  );

it("shows loading, then what the server sent, with no waitlist", async () => {
  serve(challenge());
  render(<CommunityScreen />);
  expect(screen.getByRole("progressbar")).toBeTruthy();
  for (const fact of [
    "Type: No-spend",
    "Goal: 7 days",
    "Taking part: 3",
    "XP: 50",
    "Ends: Jan 31, 2027",
  ])
    expect(await screen.findByLabelText(fact)).toBeTruthy();
  expect(screen.queryByText(/waitlist|on the list|launch/i)).toBeNull();
});

it("leaves out what the server did not send", async () => {
  serve(
    challenge({
      type: "other",
      goalValue: null,
      participants: null,
      xpReward: null,
      endDate: "bad",
    }),
    challenge({ id: "c2", endDate: null, goalUnit: null }),
  );
  render(<CommunityScreen />);
  expect(await screen.findByLabelText("Type: other")).toBeTruthy();
  expect(screen.getAllByText("Goal")).toHaveLength(1);
  expect(screen.getByLabelText("Goal: 7")).toBeTruthy();
  expect(screen.queryByText("Ends")).toBeNull();
});

it("says when none are running", async () => {
  serve();
  render(<CommunityScreen />);
  expect(await screen.findByText(/No challenges are running/)).toBeTruthy();
});

it("does not call a failed read empty, and tries again", async () => {
  list.mockRejectedValueOnce(new Error("offline"));
  render(<CommunityScreen />);
  expect(await screen.findByText(/could not load the challenges/)).toBeTruthy();
  expect(screen.queryByText(/No challenges are running/)).toBeNull();
  serve(challenge());
  fireEvent.press(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("No-spend week")).toBeTruthy();
});

describe("joining", () => {
  it("says joined only after the server has agreed", async () => {
    serve(challenge());
    let agree: (value: unknown) => void = () => undefined;
    join.mockReturnValue(new Promise((resolve) => (agree = resolve)));
    render(<CommunityScreen />);
    await pressJoin();
    const button = screen.getByRole("button", { name: /Join challenge/ });
    expect(button.props.accessibilityState).toMatchObject({
      disabled: true,
      busy: true,
    });
    expect(screen.queryByText(/You have joined/)).toBeNull();

    serve(challenge({ userJoined: true, userProgress: 2 }));
    await act(async () => agree({ success: true, data: {} }));
    expect(join).toHaveBeenCalledWith("c1");
    expect(await screen.findByText("You have joined. 2 so far.")).toBeTruthy();
  });

  it("still says joined when the list cannot be read again", async () => {
    serve(challenge());
    join.mockResolvedValue({ success: true });
    render(<CommunityScreen />);
    await screen.findByText("No-spend week");
    list.mockResolvedValue({ success: false });
    await pressJoin();
    expect(await screen.findByText("You have joined.")).toBeTruthy();
    expect(screen.queryByText(/could not load/)).toBeNull();
  });

  it.each([
    ["HTTP_409", "Challenge is full", "Challenge is full"],
    ["HTTP_500", "db stack", "We could not join you to that challenge."],
  ])("on %s shows the right reason", async (code, message, shown) => {
    serve(challenge());
    join.mockResolvedValue({ success: false, error: { code, message } });
    render(<CommunityScreen />);
    await pressJoin();
    expect(await screen.findByText(shown)).toBeTruthy();
    expect(screen.queryByText(/You have joined/)).toBeNull();
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /Join challenge/ }).props
          .accessibilityState.disabled,
      ).toBe(false),
    );
  });

  it("copes with a dropped connection", async () => {
    serve(challenge());
    join.mockRejectedValue(new Error("offline"));
    render(<CommunityScreen />);
    await pressJoin();
    expect(await screen.findByText(/could not join you/)).toBeTruthy();
  });
});
