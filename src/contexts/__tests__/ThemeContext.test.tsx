import React, { useEffect } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import Template from "@/app/template";
import { ThemeProvider, useTheme } from "@/contexts/ThemeContext";

function ThemeControls() {
  const { theme, resolvedTheme, setTheme, toggleTheme } = useTheme();
  return (
    <>
      <output aria-label="Selected theme">{theme}</output>
      <output aria-label="Resolved theme">{resolvedTheme}</output>
      <button onClick={() => setTheme("dark")}>Use dark</button>
      <button onClick={toggleTheme}>Toggle theme</button>
    </>
  );
}

describe("theme initialization and server-rendered page visibility", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = "";
    document.documentElement.style.removeProperty("--background");
  });

  afterEach(() => {
    document.querySelector('meta[name="theme-color"]')?.remove();
    document.documentElement.className = "";
    document.documentElement.style.removeProperty("--background");
  });

  it.each(["theme provider", "route transition"])(
    "%s keeps the server-rendered login visible before JavaScript runs",
    (wrapper) => {
      const login = <input aria-label="Password" type="password" />;
      const content =
        wrapper === "theme provider" ? (
          <ThemeProvider>{login}</ThemeProvider>
        ) : (
          <Template>{login}</Template>
        );
      const container = document.createElement("div");
      document.body.appendChild(container);
      try {
        container.innerHTML = renderToString(content);
        expect(container.querySelector("input")).toBeVisible();
      } finally {
        container.remove();
      }
    },
  );

  it("initializes the theme without remounting page components", () => {
    const mounted = jest.fn();
    function Page() {
      useEffect(mounted, []);
      return <input aria-label="Password" type="password" />;
    }
    render(
      <ThemeProvider>
        <Page />
      </ThemeProvider>,
    );
    expect(screen.getByLabelText("Password")).toBeVisible();
    expect(mounted).toHaveBeenCalledTimes(1);
  });

  it("reads and writes the configured storage key", () => {
    localStorage.setItem("fynvita-theme", "light");
    localStorage.setItem("custom-theme", "dark");
    render(
      <ThemeProvider storageKey="custom-theme">
        <ThemeControls />
      </ThemeProvider>,
    );
    expect(screen.getByLabelText("Selected theme")).toHaveTextContent("dark");
    expect(document.documentElement).toHaveClass("dark");
    fireEvent.click(screen.getByRole("button", { name: "Toggle theme" }));
    expect(localStorage.getItem("custom-theme")).toBe("light");
    expect(localStorage.getItem("fynvita-theme")).toBe("light");
  });

  it.each([null, "invalid"])(
    "uses the configured default when stored preference is %s",
    (stored) => {
      if (stored !== null) localStorage.setItem("fynvita-theme", stored);
      render(
        <ThemeProvider defaultTheme="dark">
          <ThemeControls />
        </ThemeProvider>,
      );
      expect(screen.getByLabelText("Selected theme")).toHaveTextContent("dark");
      expect(screen.getByLabelText("Resolved theme")).toHaveTextContent("dark");
      expect(document.documentElement).toHaveClass("dark");
    },
  );

  it("renders the page and applies its default when browser storage cannot be read", () => {
    jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Storage unavailable", "SecurityError");
    });
    render(
      <ThemeProvider defaultTheme="dark">
        <ThemeControls />
      </ThemeProvider>,
    );
    expect(screen.getByLabelText("Selected theme")).toBeVisible();
    expect(document.documentElement).toHaveClass("dark");
  });

  it("keeps theme controls working when browser storage cannot be written", () => {
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Storage unavailable", "QuotaExceededError");
    });
    render(
      <ThemeProvider defaultTheme="light">
        <ThemeControls />
      </ThemeProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Use dark" }));
    expect(screen.getByLabelText("Resolved theme")).toHaveTextContent("dark");
    expect(document.documentElement).toHaveClass("dark");
  });

  it("updates browser chrome and cleans up its listener when system appearance changes", () => {
    let change: ((event: MediaQueryListEvent) => void) | undefined;
    const removeEventListener = jest.fn();
    jest.spyOn(window, "matchMedia").mockImplementation((query) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      dispatchEvent: jest.fn(),
      addEventListener: (
        _event: string,
        listener: EventListenerOrEventListenerObject,
      ) => {
        change = listener as (event: MediaQueryListEvent) => void;
      },
      removeEventListener,
    }));
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.appendChild(meta);
    const { unmount } = render(
      <ThemeProvider>
        <ThemeControls />
      </ThemeProvider>,
    );
    expect(meta.content).toBe("#ffffff");
    expect(change).toBeDefined();
    act(() => change?.({ matches: true } as MediaQueryListEvent));
    expect(screen.getByLabelText("Resolved theme")).toHaveTextContent("dark");
    expect(document.documentElement).toHaveClass("dark");
    expect(meta.content).toBe("#0f172a");
    unmount();
    expect(removeEventListener).toHaveBeenCalledWith("change", change);
  });

  it("uses the resolved CSS background for browser chrome", () => {
    document.documentElement.style.setProperty(
      "--background",
      "222.2 47.4% 11.2%",
    );
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.appendChild(meta);
    render(
      <ThemeProvider>
        <ThemeControls />
      </ThemeProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Use dark" }));
    expect(meta.content).toBe("hsl(222.2 47.4% 11.2%)");
  });
});
