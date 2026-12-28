const mockRedirect = jest.fn();
jest.mock("next/navigation", () => ({
  redirect: (...args: unknown[]) => mockRedirect(...args),
}));

import SecuredCardsRedirect from "../page";

it("sends old links to the secured card guide", () => {
  SecuredCardsRedirect();
  expect(mockRedirect).toHaveBeenCalledWith("/credit-builder/secured-card");
});
