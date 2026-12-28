import { fireEvent, render, screen } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import { RecordedScore } from "../RecordedScore";
import { parseAmount } from "../ScreenParts";

const URL = "http://localhost/api/credit-monitoring";
const serve = (body: Record<string, unknown>) =>
  server.use(rest.get(URL, (_req, res, ctx) => res(ctx.json(body))));

describe("RecordedScore", () => {
  it("shows the average on file", async () => {
    serve({ data: { averageScore: 701 } });
    render(<RecordedScore />);
    expect(await screen.findByText("701")).toBeInTheDocument();
  });

  it("says there is no score rather than showing zero", async () => {
    serve({});
    render(<RecordedScore />);
    expect(await screen.findByText(/no score on your account/)).toBeInTheDocument();
    expect(screen.queryByText("0")).toBeNull();
  });

  it("offers a retry when the read fails", async () => {
    server.use(rest.get(URL, (_req, res, ctx) => res(ctx.status(500))));
    render(<RecordedScore />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    serve({ data: { averageScore: 701 } });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("701")).toBeInTheDocument();
  });
});

describe("parseAmount", () => {
  it.each([
    ["", null],
    ["  ", null],
    ["-1", null],
    ["abc", null],
    ["0", 0],
    ["12.5", 12.5],
  ])("parses '%s' as %s", (text, value) => {
    expect(parseAmount(text)).toBe(value);
  });
});
