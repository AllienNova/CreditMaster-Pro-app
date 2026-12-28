import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import LoginForm from "../LoginForm";
import SignUpForm from "../SignUpForm";

const mockRouter = { push: jest.fn(), refresh: jest.fn() };
jest.mock("next/navigation", () => ({
  useRouter: () => mockRouter,
  useSearchParams: () => new URLSearchParams(),
}));
jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    signIn: jest.fn(),
    signUp: jest.fn(),
    loading: false,
    error: null,
  }),
}));
jest.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));

it.each([
  ["sign in", LoginForm],
  ["sign up", SignUpForm],
])("shows and hides the password on %s", async (_name, Form) => {
  const { container } = render(<Form />);
  const input = () =>
    container.querySelector('input[autocomplete$="password"]');
  expect(input()).toHaveAttribute("type", "password");

  await userEvent.click(screen.getByRole("button", { name: /show password/i }));
  expect(input()).toHaveAttribute("type", "text");
});
