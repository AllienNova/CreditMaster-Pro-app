/** Inquiry letters and pay-for-delete scripts carry only what the reader gave. */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import CreditBuilding from "../CreditBuilding";
import InquiryRemovalTool, { buildInquiryLetter } from "../InquiryRemovalTool";
import PayForDeleteNegotiator from "../PayForDeleteNegotiator";

const writeText = jest.fn();

beforeEach(() => {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: () => "blob:x" });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: () => undefined });
  jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
});

const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("InquiryRemovalTool", () => {
  const addOne = () => {
    type("Company name", "Example Lender");
    type("Inquiry date", "2026-03-01");
    fireEvent.click(screen.getByRole("button", { name: "Write a letter" }));
  };

  it("prints the date as entered and leaves the rest in brackets", () => {
    const letter = buildInquiryLetter({ id: 1, company: "Example Lender", date: "2026-03-01" });
    expect(letter).toContain("Example Lender dated March 1, 2026");
    expect(letter).toContain("[Your name]");
    expect(letter).not.toMatch(/written permission/i);
  });

  it("writes, copies, downloads and removes a letter, with no points", async () => {
    writeText.mockResolvedValue(undefined);
    const { container } = render(<InquiryRemovalTool />);
    fireEvent.submit(screen.getByRole("button", { name: "Write a letter" }).closest("form")!);
    expect(screen.getByText(/Nothing here yet/)).toBeInTheDocument();

    addOne();
    expect(container.textContent).not.toMatch(/points|pts|% success/);
    fireEvent.click(screen.getByRole("button", { name: "Copy letter" }));
    expect(await screen.findByText("Letter copied.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Download letter" }));
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Remove Example Lender/ }));
    expect(screen.getByText(/Nothing here yet/)).toBeInTheDocument();
  });

  it("says when copying fails", async () => {
    writeText.mockRejectedValue(new Error("denied"));
    render(<InquiryRemovalTool />);
    addOne();
    fireEvent.click(screen.getByRole("button", { name: "Copy letter" }));
    expect(await screen.findByText(/Could not copy/)).toBeInTheDocument();
  });
});

describe("PayForDeleteNegotiator", () => {
  const URL_PATH = "http://localhost/api/credit-repair/negotiate";
  const fill = () => {
    type("Collection agency", "Example Agency");
    type("Original creditor", "Example Creditor");
    type("Account or reference number", "REF-1");
    type("Current balance ($)", "1000");
  };
  const submit = () =>
    fireEvent.click(screen.getByRole("button", { name: "Write my scripts" }));

  it("sends only what was typed and shows the scripts", async () => {
    let sent: Record<string, unknown> = {};
    server.use(
      rest.post(URL_PATH, async (req, res, ctx) => {
        sent = await req.json();
        return res(ctx.status(201), ctx.json({
          data: { negotiation: { scripts: { phoneScript: "PHONE", emailScript: "EMAIL", letterScript: "LETTER" } } },
        }));
      }),
    );
    writeText.mockResolvedValue(undefined);
    render(<PayForDeleteNegotiator />);
    fill();
    expect(screen.getByText(/Your offer is \$400/)).toBeInTheDocument();
    type("Your offer (% of the balance)", "25");
    expect(screen.getByText(/Your offer is \$250/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: /financial hardship/ }));
    submit();

    expect(await screen.findByText("PHONE")).toBeInTheDocument();
    expect(sent).toEqual({
      collectionId: "REF-1",
      collectionAgency: "Example Agency",
      originalCreditor: "Example Creditor",
      currentBalance: 1000,
      targetSettlement: 25,
      financialHardship: true,
      letterDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });

    fireEvent.click(screen.getByRole("button", { name: "Letter" }));
    expect(screen.getByRole("region", { name: "Letter text" })).toHaveTextContent("LETTER");
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(await screen.findByText("Copied.")).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith("LETTER");
    writeText.mockRejectedValue(new Error("denied"));
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(await screen.findByText(/Could not copy/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Download" }));
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled();
  });

  it.each([
    ["the request fails", 500, {}],
    ["no scripts come back", 201, { data: {} }],
  ])("shows an error when %s", async (_name, status, body) => {
    server.use(rest.post(URL_PATH, (_req, res, ctx) => res(ctx.status(status), ctx.json(body))));
    render(<PayForDeleteNegotiator />);
    fill();
    submit();
    expect(await screen.findByRole("alert")).toHaveTextContent("could not write");
  });

  it("leads to the profile when the name or address is missing", async () => {
    server.use(rest.post(URL_PATH, (_req, res, ctx) =>
      res(ctx.status(422), ctx.json({ error: "Add your full name.", reason: "profile_incomplete" }))));
    render(<PayForDeleteNegotiator />);
    fill();
    submit();
    expect(await screen.findByRole("alert")).toHaveTextContent("Add your full name.");
    expect(screen.getByRole("link", { name: "Open my profile" })).toHaveAttribute("href", "/settings/profile");
  });

  it("does not submit without a balance", async () => {
    render(<PayForDeleteNegotiator />);
    fireEvent.submit(screen.getByRole("button", { name: "Write my scripts" }).closest("form")!);
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });
});

describe("CreditBuilding", () => {
  it("compares the options without prices, dates or promises", () => {
    const { container } = render(<CreditBuilding />);
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(4);
    expect(container.textContent).not.toMatch(/\$|\d+%|boost|instant/i);
  });
});
