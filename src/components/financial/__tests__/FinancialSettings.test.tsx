import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import FinancialSettings from "../FinancialSettings";

jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1" }, loading: false }),
}));

const URL = "http://localhost/api/notifications/preferences";

const STORED = {
  emailEnabled: false,
  pushEnabled: true,
  smsEnabled: true,
  channels: { payment_reminder: true, promotion: false, system: true },
};

function answerGet(status = 200) {
  server.use(
    rest.get(URL, (_req, res, ctx) =>
      res(ctx.status(status), ctx.json({ preferences: STORED })),
    ),
  );
}

function answerPut(status: number, onBody?: (body: unknown) => void) {
  server.use(
    rest.put(URL, async (req, res, ctx) => {
      onBody?.(await req.json());
      return res(ctx.status(status), ctx.json({ success: status === 200 }));
    }),
  );
}

describe("FinancialSettings", () => {
  it("shows the stored choices and no switches the server cannot store", async () => {
    answerGet();
    render(<FinancialSettings />);

    expect(await screen.findByLabelText("Email notifications")).not.toBeChecked();
    expect(screen.getByLabelText("Push notifications")).toBeChecked();
    expect(screen.queryByText("Sync Frequency")).not.toBeInTheDocument();
    expect(screen.queryByText("Large Transactions")).not.toBeInTheDocument();
  });

  it("saves every change, and only this screen's fields", async () => {
    const saved = jest.fn();
    answerGet();
    answerPut(200, saved);
    render(<FinancialSettings />);

    fireEvent.click(await screen.findByLabelText("Email notifications"));
    fireEvent.click(screen.getByLabelText("Push notifications"));
    fireEvent.click(screen.getByLabelText("Bill reminders"));
    fireEvent.click(screen.getByLabelText("Offers and news"));
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));

    expect(await screen.findByText("Settings saved.")).toBeInTheDocument();
    expect(saved).toHaveBeenCalledWith({
      emailEnabled: true,
      pushEnabled: false,
      channels: { payment_reminder: false, promotion: true },
    });
  });

  it("does not claim success when the save fails", async () => {
    answerGet();
    answerPut(500);
    render(<FinancialSettings />);

    fireEvent.click(await screen.findByRole("button", { name: "Save settings" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/not saved/);
    expect(screen.queryByText("Settings saved.")).not.toBeInTheDocument();
  });

  it("shows an error and retries when loading fails", async () => {
    answerGet(500);
    render(<FinancialSettings />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();

    answerGet();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect(screen.getByLabelText("Push notifications")).toBeChecked(),
    );
  });
});
