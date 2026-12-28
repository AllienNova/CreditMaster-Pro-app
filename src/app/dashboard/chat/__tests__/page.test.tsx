const mockRedirect = jest.fn();
jest.mock("next/navigation", () => ({
  redirect: (...args: unknown[]) => mockRedirect(...args),
}));

import DashboardChatRedirect from "../page";

it("sends old links to the working chat", () => {
  DashboardChatRedirect();
  expect(mockRedirect).toHaveBeenCalledWith("/chat");
});
