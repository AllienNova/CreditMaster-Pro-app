const mockRedirect = jest.fn();
jest.mock("next/navigation", () => ({ redirect: (path: string) => mockRedirect(path) }));

import WithdrawnAnalysisPage from "../page";

it("sends old links to stock research", () => {
  WithdrawnAnalysisPage();
  expect(mockRedirect).toHaveBeenCalledWith("/investments/research");
});
