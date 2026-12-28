/**
 * Screens that duplicated another one, or showed only invented data, now send
 * the person to the real screen. Their old content must not come back.
 */

import React from "react";
import { render } from "@testing-library/react-native";
import ScreenCreditRepairCards from "../../../app/credit-repair/cards";
import ScreenCreditRepairBuilding from "../../../app/credit-repair/building";
import ScreenCreditRepairPayments from "../../../app/credit-repair/payments";
import ScreenCreditRepairDisputes from "../../../app/credit-repair/disputes";
import ScreenDisputeAnalytics from "../../../app/dispute/analytics";
import ScreenCreditMonitoring from "../../../app/credit/monitoring";
import ScreenCreditIndex from "../../../app/credit/index";
import ScreenIdentityDarkWeb from "../../../app/identity/dark-web";
import ScreenTabsLoans from "../../../app/(tabs)/loans";
import ScreenStudentLoansAdd from "../../../app/student-loans/add";
import ScreenStudentLoansStrategies from "../../../app/student-loans/strategies";
import ScreenStudentLoansEligibility from "../../../app/student-loans/eligibility";
import ScreenCreditBuilderScoreSimulator from "../../../app/credit-builder/score-simulator";
import ScreenCreditBuilderBudget from "../../../app/credit-builder/budget";
import ScreenCreditBuilderGoodwill from "../../../app/credit-builder/goodwill";

it.each([
  [
    "credit-repair/cards",
    ScreenCreditRepairCards,
    "/credit-builder/secured-card",
  ],
  ["credit-repair/building", ScreenCreditRepairBuilding, "/credit-builder"],
  ["credit-repair/payments", ScreenCreditRepairPayments, "/financial/bills"],
  ["credit-repair/disputes", ScreenCreditRepairDisputes, "/(tabs)/disputes"],
  ["dispute/analytics", ScreenDisputeAnalytics, "/analytics/disputes"],
  ["credit/monitoring", ScreenCreditMonitoring, "/monitoring"],
  ["credit/index", ScreenCreditIndex, "/(tabs)/credit"],
  ["identity/dark-web", ScreenIdentityDarkWeb, "/identity"],
  ["(tabs)/loans", ScreenTabsLoans, "/student-loans"],
  ["student-loans/add", ScreenStudentLoansAdd, "/student-loans"],
  ["student-loans/strategies", ScreenStudentLoansStrategies, "/loans/programs"],
  [
    "student-loans/eligibility",
    ScreenStudentLoansEligibility,
    "/loans/programs",
  ],
  [
    "credit-builder/score-simulator",
    ScreenCreditBuilderScoreSimulator,
    "/credit-builder/simulator",
  ],
  ["credit-builder/budget", ScreenCreditBuilderBudget, "/financial/budgets"],
  [
    "credit-builder/goodwill",
    ScreenCreditBuilderGoodwill,
    "/credit-repair/goodwill",
  ],
])("%s redirects to the real screen", (_name, Screen, href) => {
  const { UNSAFE_getByProps } = render(<Screen />);
  expect(UNSAFE_getByProps({ href })).toBeTruthy();
});
