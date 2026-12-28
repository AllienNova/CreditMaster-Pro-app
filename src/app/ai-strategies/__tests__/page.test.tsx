import { redirect } from "next/navigation";
import AIStrategiesRedirect from "../page";

jest.mock("next/navigation", () => ({ redirect: jest.fn() }));

it("sends old links to the student loans page", () => {
  AIStrategiesRedirect();
  expect(redirect).toHaveBeenCalledWith("/student-loans");
});
