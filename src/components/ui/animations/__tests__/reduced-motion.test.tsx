import { render, screen, waitFor } from "@testing-library/react";
import { FadeIn } from "../FadeIn";

const originalMatchMedia = window.matchMedia;
afterEach(() => {
  window.matchMedia = originalMatchMedia;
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
