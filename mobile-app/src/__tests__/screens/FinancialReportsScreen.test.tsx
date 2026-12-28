/** Reports: links to real figures, and no file that does not exist. */

import React from "react";
import fs from "fs";
import path from "path";
import { router } from "expo-router";
import { fireEvent, render, screen } from "@testing-library/react-native";

import ReportsScreen from "../../../app/financial/reports";

it("lists no report, size, schedule or generate button", () => {
  render(<ReportsScreen />);
  expect(screen.getByText(/cannot download a report/)).toBeTruthy();
  for (const invented of [
    /\d MB/,
    /Download$/,
    /Generate/,
    /Scheduled/,
    /Share/,
  ]) {
    expect(screen.queryByText(invented)).toBeNull();
  }
});

it("every row opens a screen that exists", () => {
  render(<ReportsScreen />);
  const links = screen.getAllByRole("link");
  expect(links).toHaveLength(5);
  links.forEach((link) => fireEvent.press(link));

  const hrefs = (router.push as jest.Mock).mock.calls.map(([href]) =>
    String(href),
  );
  expect(new Set(hrefs).size).toBe(5);
  for (const href of hrefs) {
    const base = path.join(process.cwd(), "app", href);
    expect(
      fs.existsSync(`${base}.tsx`) ||
        fs.existsSync(path.join(base, "index.tsx")),
    ).toBe(true);
  }
});
