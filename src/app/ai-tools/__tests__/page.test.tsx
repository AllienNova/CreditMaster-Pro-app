import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import AIToolsPage from "../page";

jest.mock("@/components/aiml/AIChat", () =>
  function Chat() {
    return <p>chat tool</p>;
  });
jest.mock("@/components/aiml/CreditAnalyzer", () =>
  function Analyzer() {
    return <p>analyzer tool</p>;
  });
jest.mock("@/components/aiml/DisputeGenerator", () =>
  function Dispute() {
    return <p>dispute tool</p>;
  });
jest.mock("@/components/aiml/LoanStrategyCalculator", () =>
  function Loan() {
    return <p>loan tool</p>;
  });

const originalFetch = global.fetch;

function serve(data: Record<string, boolean>) {
  global.fetch = jest.fn(() =>
    Promise.resolve({ ok: true, json: () => Promise.resolve({ data }) }),
  ) as unknown as typeof fetch;
}

const names = () => screen.getAllByRole("button", { pressed: false }).map((b) => b.textContent);

afterEach(() => window.history.replaceState(null, "", "/"));
afterAll(() => {
  global.fetch = originalFetch;
});

describe("AI tools page", () => {
  it("opens on chat and offers only the working tools while Gemini is off", async () => {
    serve({ tools: false, documents: false, vault: false, consent: false });
    render(<AIToolsPage />);
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    expect(screen.getByText("chat tool")).toBeInTheDocument();
    expect(names()).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: /Dispute letters/ }));
    expect(screen.getByText("dispute tool")).toBeInTheDocument();
  });

  it("adds the Gemini tools that are on, without the document ones", async () => {
    serve({ tools: true, documents: false, vault: false, consent: true });
    render(<AIToolsPage />);
    expect(await screen.findByRole("button", { name: /Voice coach/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Document scanner/ })).not.toBeInTheDocument();
  });

  it("explains itself when a link points at a tool that is off", async () => {
    window.history.replaceState(null, "", "/ai-tools?tool=podcast");
    serve({ tools: false, documents: false, vault: false, consent: false });
    render(<AIToolsPage />);
    expect(await screen.findByText("This tool isn't available yet")).toBeInTheDocument();
  });
});
