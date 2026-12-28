/**
 * AutoSaveToggle Component Tests
 *
 * Tests for the auto-save toggle with amount editing functionality.
 */

import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import AutoSaveToggle from "../AutoSaveToggle";

describe("AutoSaveToggle", () => {
  const defaultProps = {
    goalId: "goal-1",
    enabled: false,
    amount: 100,
    onToggle: jest.fn(() => Promise.resolve()),
  };

  beforeEach(() => {
    defaultProps.onToggle = jest.fn(() => Promise.resolve());
  });

  it("renders without crashing", () => {
    const { container } = render(<AutoSaveToggle {...defaultProps} />);
    expect(container.firstChild).toBeInTheDocument();
  });

  it("names the plan", () => {
    render(<AutoSaveToggle {...defaultProps} />);
    expect(screen.getByText("Monthly saving plan")).toBeInTheDocument();
  });

  it("displays enable text when disabled", () => {
    render(<AutoSaveToggle {...defaultProps} enabled={false} />);
    expect(
      screen.getByText("Set an amount to aim for each month"),
    ).toBeInTheDocument();
  });

  it("displays formatted amount when enabled", () => {
    render(<AutoSaveToggle {...defaultProps} enabled={true} amount={200} />);
    expect(
      screen.getByText("Planning to save $200 a month"),
    ).toBeInTheDocument();
  });

  it("calls onToggle when toggle button is clicked", async () => {
    render(<AutoSaveToggle {...defaultProps} enabled={false} />);

    const toggleButton = screen.getByRole("button");
    fireEvent.click(toggleButton);

    await waitFor(() => {
      expect(defaultProps.onToggle).toHaveBeenCalledWith(
        "goal-1",
        true,
        100,
      );
    });
  });

  it("shows Edit button and monthly amount when enabled", () => {
    render(<AutoSaveToggle {...defaultProps} enabled={true} amount={100} />);
    expect(screen.getByText("Edit")).toBeInTheDocument();
    expect(screen.getByText("$100")).toBeInTheDocument();
  });

  it("shows amount editor when Edit is clicked", () => {
    render(<AutoSaveToggle {...defaultProps} enabled={true} amount={100} />);

    fireEvent.click(screen.getByText("Edit"));

    expect(screen.getByRole("spinbutton")).toBeInTheDocument();
    expect(screen.getByText("Save")).toBeInTheDocument();
    expect(screen.getByText("Cancel")).toBeInTheDocument();
  });

  it("says plainly that no money is moved", () => {
    render(<AutoSaveToggle {...defaultProps} enabled={true} amount={100} />);
    expect(screen.getByText(/no transfer is made for you/)).toBeInTheDocument();
    expect(
      screen.queryByText(/automatically (saved|transferred)/),
    ).not.toBeInTheDocument();
  });

  it("rejects an amount of zero, then saves a valid one", async () => {
    render(<AutoSaveToggle {...defaultProps} enabled={true} amount={100} />);
    fireEvent.click(screen.getByText("Edit"));
    const amount = screen.getByLabelText("Monthly amount");
    fireEvent.change(amount, { target: { value: "0" } });
    fireEvent.click(screen.getByText("Save"));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter an amount");
    expect(defaultProps.onToggle).not.toHaveBeenCalled();

    fireEvent.change(amount, { target: { value: "150" } });
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() =>
      expect(defaultProps.onToggle).toHaveBeenCalledWith("goal-1", true, 150),
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("restores the saved amount on cancel", () => {
    render(<AutoSaveToggle {...defaultProps} enabled={true} amount={100} />);
    fireEvent.click(screen.getByText("Edit"));
    fireEvent.change(screen.getByLabelText("Monthly amount"), {
      target: { value: "5" },
    });
    fireEvent.click(screen.getByText("Cancel"));
    expect(screen.getByText("$100")).toBeInTheDocument();
  });
});
