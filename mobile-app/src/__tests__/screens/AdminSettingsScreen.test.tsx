/**
 * Admin settings: no control here has anything behind it (SF-26), so the
 * screen may only say where each setting is controlled.
 */

import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";

import AdminConfigScreen from "../../../app/admin/config";
import AdminFeaturesScreen from "../../../app/admin/features";
import AdminSettingsScreen from "../../../app/admin/settings";

describe("AdminSettingsScreen", () => {
  it("says where settings are controlled, with no switch or action", () => {
    render(<AdminSettingsScreen />);

    expect(screen.getByText(/no switch that closes the site/)).toBeTruthy();
    expect(screen.getByText(/feature_flags database table/)).toBeTruthy();
    expect(screen.queryAllByRole("switch")).toHaveLength(0);
    expect(screen.queryByText(/Rotate API Keys|Invalidate All Sessions/)).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it("goes back from the header", () => {
    render(<AdminSettingsScreen />);
    fireEvent.press(screen.getByLabelText("Go back"));
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it("answers on the two retired addresses", () => {
    expect(AdminConfigScreen).toBe(AdminSettingsScreen);
    expect(AdminFeaturesScreen).toBe(AdminSettingsScreen);
  });
});
