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
