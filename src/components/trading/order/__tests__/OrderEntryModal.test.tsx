import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import OrderEntryModal from "../OrderEntryModal";

const URL = "http://localhost/api/trading/orders";

function answer(status: number, body: object, seen?: (body: unknown) => void) {
  server.use(
    rest.post(URL, async (req, res, ctx) => {
      seen?.(await req.json());
      return res(ctx.status(status), ctx.json(body));
    }),
  );
}

function open() {
  const onClose = jest.fn();
  const onCreated = jest.fn();
  render(<OrderEntryModal onClose={onClose} onCreated={onCreated} />);
  const fill = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fill("Symbol", "msft");
  fill("Shares", "3");
  return { onClose, onCreated, fill };
}

const submit = (side = "buy") =>
  fireEvent.click(screen.getByRole("button", { name: `Create ${side} order` }));

describe("OrderEntryModal", () => {
  it("creates a limit order and closes", async () => {
    const seen = jest.fn();
    answer(200, { success: true }, seen);
    const { onClose, onCreated, fill } = open();
    fill("Limit price", "410.25");
    fill("Stop loss (optional)", "400");
    submit();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onCreated).toHaveBeenCalled();
    expect(seen).toHaveBeenCalledWith({
      action: "create",
      symbol: "MSFT",
      side: "buy",
      type: "limit",
      quantity: 3,
      limitPrice: 410.25,
      stopLossPrice: 400,
      timeInForce: "day",
    });
  });

  it("sends no limit price with a market order", async () => {
    const seen = jest.fn();
    answer(200, { success: true }, seen);
    const { onClose } = open();
    fireEvent.click(screen.getByRole("radio", { name: "Sell" }));
    fireEvent.click(screen.getByRole("radio", { name: "Market" }));
    expect(screen.queryByLabelText("Limit price")).not.toBeInTheDocument();
    submit("sell");
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(seen.mock.calls[0][0]).not.toHaveProperty("limitPrice");
  });

  it.each([
    [403, { error: "Compliance gate blocked", blockedGates: [{ reason: "Day trade limit reached" }] }, "Day trade limit reached"],
    [400, { validation: { errors: [{ message: "Order is too large" }] } }, "Order is too large"],
    [402, { error: "Insufficient credits" }, "Insufficient credits"],
    [500, {}, "The order was not created. Please try again."],
  ])("says why a %d refusal happened and stays open", async (status, body, text) => {
    answer(status, body);
    const { onClose, onCreated, fill } = open();
    fill("Limit price", "10");
    submit();
    expect(await screen.findByRole("alert")).toHaveTextContent(text);
    expect(onClose).not.toHaveBeenCalled();
    expect(onCreated).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Create buy order" })).toBeEnabled();
  });

  it("does not claim either outcome when the connection drops", async () => {
    server.use(rest.post(URL, (_req, res) => res.networkError("down")));
    const { fill } = open();
    fill("Limit price", "10");
    submit();
    expect(await screen.findByRole("alert")).toHaveTextContent(/Check your orders/);
  });
});
