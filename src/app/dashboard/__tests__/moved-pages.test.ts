import { redirect } from "next/navigation";
import DashboardDocumentsPage from "../documents/page";
import DashboardReportsPage from "../reports/page";

jest.mock("next/navigation", () => ({ redirect: jest.fn() }));

describe("dashboard pages that moved", () => {
  it.each([
    ["documents", DashboardDocumentsPage, "/documents"],
    ["reports", DashboardReportsPage, "/financial/reports"],
  ])("sends /dashboard/%s to the working page", (_name, page, target) => {
    page();
    expect(redirect).toHaveBeenCalledWith(target);
  });
});
