import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import PrivacySettingsPage from "../page";

type FetchArgs = [RequestInfo | URL, RequestInit | undefined];

function jsonResponse(body: unknown, ok = true, status = 200) {
  return Promise.resolve({
    ok,
    status,
    json: () => Promise.resolve(body),
  } as Response);
}

describe("/settings/privacy", () => {
  let calls: FetchArgs[];

  beforeEach(() => {
    calls = [];
  });

  function mockFetch(handler: (url: string, init?: RequestInit) => Promise<Response>) {
    global.fetch = ((url: RequestInfo | URL, init?: RequestInit) => {
      calls.push([url, init]);
      return handler(String(url), init);
    }) as typeof fetch;
  }

  it("shows the server's latest consent per type, defaulting to off", async () => {
    mockFetch(() =>
      jsonResponse({
        data: {
          consents: [
            { consentType: "analytics", granted: true, timestamp: "2026-10-02" },
            { consentType: "analytics", granted: false, timestamp: "2026-10-01" },
          ],
        },
      }),
    );
    render(<PrivacySettingsPage />);

    const analytics = await screen.findByRole("switch", { name: "Product analytics" });
    expect(analytics).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("switch", { name: "Share data with partners" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  it("records a toggle with the consent API", async () => {
    mockFetch((_url, init) =>
      init?.method === "POST"
        ? jsonResponse({ success: true })
        : jsonResponse({ data: { consents: [] } }),
    );
    render(<PrivacySettingsPage />);

    const ai = await screen.findByRole("switch", { name: "AI-powered insights" });
    fireEvent.click(ai);

    await waitFor(() => expect(ai).toHaveAttribute("aria-checked", "true"));
    const post = calls.find(([, init]) => init?.method === "POST");
    expect(post?.[0]).toBe("/api/privacy/consent");
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
      consentType: "ai_processing",
      granted: true,
    });
    expect(await screen.findByText("Preference saved.")).toBeInTheDocument();
  });

  it("rolls a toggle back when the server rejects it", async () => {
    mockFetch((_url, init) =>
      init?.method === "POST"
        ? jsonResponse({ error: "nope" }, false, 500)
        : jsonResponse({ data: { consents: [] } }),
    );
    render(<PrivacySettingsPage />);

    const marketing = await screen.findByRole("switch", { name: "Product news and offers" });
    fireEvent.click(marketing);

    expect(
      await screen.findByText("We couldn't save that preference. Please try again."),
    ).toBeInTheDocument();
    expect(marketing).toHaveAttribute("aria-checked", "false");
  });

  it("only enables permanent deletion after typing DELETE", async () => {
    mockFetch(() => jsonResponse({ data: { consents: [] } }));
    render(<PrivacySettingsPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Delete my account" }));
    const confirmBtn = screen.getByRole("button", { name: "Permanently delete" });
    expect(confirmBtn).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Type DELETE to confirm"), {
      target: { value: "DELETE" },
    });
    expect(confirmBtn).toBeEnabled();
  });
});
