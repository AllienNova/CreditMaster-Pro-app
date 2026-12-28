/**
 * The two older report screens listed files that did not exist and claimed to
 * generate more. Both now open app/financial/reports.tsx.
 */

import React from "react";
import { render } from "@testing-library/react-native";

import DashboardReports from "../../../app/dashboard/reports";
import AnalyticsReports from "../../../app/analytics/reports";
import LoansTab from "../../../app/(tabs)/loans";
import AiCoach from "../../../app/financial-intelligence/ai-coach";
import ActionPlan from "../../../app/financial-intelligence/action-plan";
import DebtPayoff from "../../../app/financial-intelligence/debt-payoff";
import SpendingInsights from "../../../app/financial-intelligence/spending-insights";
import GoalsManager from "../../../app/financial-intelligence/goals-manager";
import SmartBudget from "../../../app/financial-intelligence/smart-budget";

it.each([
  ["dashboard reports", DashboardReports, "/financial/reports"],
  ["analytics reports", AnalyticsReports, "/financial/reports"],
  ["loans tab", LoansTab, "/student-loans"],
  ["ai coach", AiCoach, "/coach"],
  ["action plan", ActionPlan, "/coach/recommendations"],
  ["debt payoff", DebtPayoff, "/financial/debt"],
  ["spending insights", SpendingInsights, "/insights/spending"],
  ["goals manager", GoalsManager, "/financial/goals"],
  [
    "smart budget",
    SmartBudget,
    "/financial-intelligence/smart-budget-enhanced",
  ],
])(
  "%s opens the real screen and shows nothing of its own",
  (_n, Screen, href) => {
    const tree = render(<Screen />).toJSON();
    expect(tree).toMatchObject({ type: "Redirect", props: { href } });
  },
);
