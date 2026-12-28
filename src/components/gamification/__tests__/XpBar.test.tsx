import { render, screen } from "@testing-library/react";
import { StreakDisplay } from "../StreakDisplay";
import { XpBar } from "../XpBar";

describe("XpBar", () => {
  it("draws the server's level progress, not a figure derived from total XP", () => {
    render(<XpBar progress={40} xpToNextLevel={1500} currentLevel={3} />);
    const bar = screen.getByRole("progressbar", { name: "Level 3 progress" });
    expect(bar).toHaveAttribute("aria-valuenow", "40");
    expect(bar.firstElementChild).toHaveStyle({ width: "40%" });
    expect(screen.getByText("1,500 XP to level 4")).toBeInTheDocument();
  });

  it.each([
    [-20, "0"],
    [140, "100"],
  ])("keeps %s within the bar", (progress, shown) => {
    render(<XpBar progress={progress} xpToNextLevel={10} currentLevel={1} />);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", shown);
  });

  it("says so at the top level", () => {
    render(<XpBar progress={100} xpToNextLevel={0} currentLevel={10} />);
    expect(screen.getByText("Top level reached")).toBeInTheDocument();
  });
});

describe("StreakDisplay", () => {
  it("names the number it shows", () => {
    render(<StreakDisplay streak={0} multiplier={1} />);
    expect(screen.getByText("0-day streak")).toBeInTheDocument();
    expect(screen.queryByText(/XP bonus/)).not.toBeInTheDocument();
  });

  it("shows the bonus and a longer past streak", () => {
    render(<StreakDisplay streak={3} multiplier={1.5} longestStreak={9} />);
    expect(screen.getByText("1.50x XP bonus")).toBeInTheDocument();
    expect(screen.getByText("Best: 9d")).toBeInTheDocument();
  });
});
