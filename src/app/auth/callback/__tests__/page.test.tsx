import { render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";

import AuthCallbackPage from "../page";

let query = "";
const mockExchange = jest.fn();
const mockRouter = { push: jest.fn() };

jest.mock("next/navigation", () => ({
  useRouter: () => mockRouter,
  useSearchParams: () => mockParams(),
}));
jest.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { exchangeCodeForSession: (code: string) => mockExchange(code) },
  }),
}));

// One stable object per query: the page's effect depends on it.
let params = new URLSearchParams();
const mockParams = () => {
  if (params.toString() !== query) params = new URLSearchParams(query);
  return params;
};

describe("auth callback", () => {
  it("shows one main, one h1 and a way back when sign-in fails", async () => {
    query = new URLSearchParams({
      error: "access_denied",
      error_description: "Call 555 to unlock your account",
    }).toString();
    render(<AuthCallbackPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We could not sign you in",
    );
    // The description comes from the URL, so it must not reach the page.
    expect(screen.queryByText(/Call 555/)).not.toBeInTheDocument();
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Back to sign in" })).toHaveAttribute(
      "href",
      "/auth/login",
    );
  });

  it("sends a signed-in user on, but never to another site", async () => {
    query = new URLSearchParams({
      code: "c1",
      next: "https://evil.example",
    }).toString();
    mockExchange.mockResolvedValue({ data: { user: { id: "u" } }, error: null });
    render(<AuthCallbackPage />);

    await waitFor(() => expect(mockRouter.push).toHaveBeenCalled());
    expect(mockRouter.push).not.toHaveBeenCalledWith(
      expect.stringContaining("evil.example"),
    );
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("fails visibly when the code is refused", async () => {
    query = "code=used";
    mockExchange.mockResolvedValue({ data: {}, error: new Error("bad code") });
    render(<AuthCallbackPage />);

    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });
});
