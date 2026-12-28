import { render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { renderToString } from "react-dom/server.node";
import { FadeIn } from "../FadeIn";
import { ScrollReveal } from "../ScrollReveal";
import { StaggerList } from "../StaggerList";

function setReducedMotion(matches: boolean) {
  window.matchMedia = jest.fn((media: string) => ({
    matches,
    media,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  })) as unknown as typeof window.matchMedia;
}

function markup(ui: ReactElement, reduced: boolean): string {
  setReducedMotion(reduced);
  return renderToString(ui);
}

const originalMatchMedia = window.matchMedia;
afterEach(() => {
  window.matchMedia = originalMatchMedia;
});

// The first render has to match the server's, whatever the visitor prefers.
it.each([
  ["FadeIn", <FadeIn key="f">Hello</FadeIn>],
  ["ScrollReveal", <ScrollReveal key="s" delay={0.2}>Hello</ScrollReveal>],
  ["StaggerList", <StaggerList key="l">{["Hello", null]}</StaggerList>],
])("%s renders the same first markup with reduced motion", (_name, ui) => {
  expect(markup(ui, true)).toBe(markup(ui, false));
});

/** The server cannot know the setting, so the first render has it off. */
function reduceMotionAfterFirstRender() {
  let reads = 0;
  window.matchMedia = ((query: string) => ({
    get matches() {
      reads += 1;
      return reads > 1;
    },
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
}

it.each(["up", "down", "left", "right"] as const)(
  "leaves content in place for reduced motion (%s)",
  async (direction) => {
    reduceMotionAfterFirstRender();
    render(
      <FadeIn direction={direction} data-testid="content">
        Hello
      </FadeIn>,
    );
    const content = screen.getByTestId("content");
    await waitFor(() => expect(content.style.opacity).toBe("1"));
    await waitFor(() => expect(content.style.transform).toMatch(/^(none)?$/));
  },
);
