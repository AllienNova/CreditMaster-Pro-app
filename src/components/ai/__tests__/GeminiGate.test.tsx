import { render, screen, waitFor } from "@testing-library/react";
import { gated, WhenGeminiOn } from "../GeminiGate";
import type { GeminiAvailability } from "@/lib/ai/gemini-access";

const originalFetch = global.fetch;
const on: GeminiAvailability = { tools: true, documents: true, vault: true, consent: true };

function serve(data: Partial<GeminiAvailability>, ok = true) {
  global.fetch = jest.fn(() =>
    Promise.resolve({ ok, json: () => Promise.resolve({ data: { ...on, ...data } }) }),
  ) as unknown as typeof fetch;
}

const Tool = gated(({ label }: { label: string }) => <button>{label}</button>, "documents");

afterAll(() => {
  global.fetch = originalFetch;
});

describe("GeminiGate", () => {
  it("shows the tool, with its props, once the server says it is on", async () => {
    serve({});
    render(<Tool label="Scan" />);
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Scan" })).toBeInTheDocument();
  });

  it.each([
    ["the tools are off", () => serve({ tools: false })],
    ["this tool's own switch is off", () => serve({ documents: false })],
    ["the server refuses", () => serve({}, false)],
    [
      "the request fails",
      () => {
        global.fetch = jest.fn(() => Promise.reject(new Error("offline")));
      },
    ],
  ])("says it is not available when %s", async (_case, arrange) => {
    arrange();
    render(<Tool label="Scan" />);
    expect(await screen.findByText("This tool isn't available yet")).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("href", "/ai-tools");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("asks for consent before showing the tool", async () => {
    serve({ consent: false });
    render(<Tool label="Scan" />);
    expect(await screen.findByRole("link", { name: "Open Privacy settings" })).toHaveAttribute(
      "href",
      "/settings/privacy",
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("leaves nothing in a larger page when the tool is off", async () => {
    serve({ tools: false });
    const { container } = render(<WhenGeminiOn>panel</WhenGeminiOn>);
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
