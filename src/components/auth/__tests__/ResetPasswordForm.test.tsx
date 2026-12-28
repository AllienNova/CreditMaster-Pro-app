import { act, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";

import ResetPasswordForm from "../ResetPasswordForm";

let query = "";
let onEvent: ((event: string) => void) | undefined;
const mockRequest = jest.fn();
const mockUpdate = jest.fn();
const mockRouter = { push: jest.fn() };

jest.mock("next/navigation", () => ({
  useRouter: () => mockRouter,
  useSearchParams: () => new URLSearchParams(query),
}));
jest.mock("@/components/brand", () => ({ BrandMark: () => null }));
jest.mock("@/lib/auth/auth-service", () => ({
  authService: {
    requestPasswordReset: (data: unknown) => mockRequest(data),
    updatePassword: (data: unknown) => mockUpdate(data),
  },
}));
jest.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: {
      onAuthStateChange: (handler: (event: string) => void) => {
        onEvent = handler;
        return { data: { subscription: { unsubscribe: () => undefined } } };
      },
    },
  }),
}));

const setPassword = (value: string, confirm = value) => {
  fireEvent.change(screen.getByLabelText("New Password"), {
    target: { value },
  });
  fireEvent.change(screen.getByLabelText("Confirm Password"), {
    target: { value: confirm },
  });
  fireEvent.click(screen.getByRole("button", { name: "Update Password" }));
};

describe("ResetPasswordForm", () => {
  beforeEach(() => {
    query = "";
    onEvent = undefined;
  });

  it("opens the new-password form for the emailed link", async () => {
    query = "code=abc";
    mockUpdate.mockResolvedValue({ success: true });
    render(<ResetPasswordForm />);

    setPassword("a-long-password");

    expect(await screen.findByText("Password updated")).toBeInTheDocument();
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ newPassword: "a-long-password" }),
    );
  });

  it("opens the new-password form when the recovery session arrives", () => {
    render(<ResetPasswordForm />);
    expect(screen.queryByLabelText("New Password")).not.toBeInTheDocument();

    act(() => onEvent?.("PASSWORD_RECOVERY"));

    expect(screen.getByLabelText("New Password")).toBeInTheDocument();
  });

  it("explains a dead link and offers a new one", () => {
    query = "error=access_denied&error_code=otp_expired";
    render(<ResetPasswordForm />);

    expect(screen.getByRole("alert")).toHaveTextContent(/expired/);
    expect(screen.getByLabelText("Email Address")).toBeInTheDocument();
  });

  it("does not reveal whether the address has an account", async () => {
    mockRequest.mockResolvedValue({ success: true });
    render(<ResetPasswordForm />);
    fireEvent.change(screen.getByLabelText("Email Address"), {
      target: { value: "a@example.com" },
    });
    fireEvent.submit(screen.getByLabelText("Email Address").closest("form")!);

    expect(
      await screen.findByText(/If that address has a Fynvita account/),
    ).toBeInTheDocument();
  });

  it("keeps the form and shows the error when the update fails", async () => {
    query = "code=abc";
    mockUpdate.mockResolvedValue({ success: false, error: "Session missing" });
    render(<ResetPasswordForm />);

    setPassword("a-long-password", "something-else");
    expect(screen.getByRole("alert")).toHaveTextContent(/do not match/);

    setPassword("a-long-password");
    expect(await screen.findByText("Session missing")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(screen.getByLabelText("New Password")).toHaveAttribute(
      "type",
      "text",
    );

    fireEvent.click(screen.getByRole("button", { name: "Send me a new link" }));
    expect(screen.getByLabelText("Email Address")).toBeInTheDocument();
  });
});
