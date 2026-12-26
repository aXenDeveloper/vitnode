import { fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";

import { GiphyGif } from "./giphy-gif";

const gif = {
  alt: "Waving",
  height: 240,
  src: "https://media.giphy.com/media/example/giphy.gif",
  still: null,
  width: 320,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

it("keeps a posterless GIF still through hydration until playback is requested", () => {
  vi.stubGlobal("matchMedia", () => ({
    addEventListener: vi.fn(),
    matches: true,
    removeEventListener: vi.fn(),
  }));
  const content = <GiphyGif gif={gif} />;
  const container = document.createElement("div");
  container.innerHTML = renderToString(content);
  expect(container.querySelector("img")).toBeNull();

  document.body.append(container);
  render(content, { container, hydrate: true });
  expect(container.querySelector("img")).toBeNull();
  fireEvent.click(
    screen.getByRole("button", {
      name: "core.global.editor.giphy.play",
    }),
  );
  expect(screen.getByRole("img").getAttribute("src")).toBe(gif.src);
});

it("autoplays a posterless GIF with no motion preference", () => {
  vi.stubGlobal("matchMedia", () => ({
    addEventListener: vi.fn(),
    matches: false,
    removeEventListener: vi.fn(),
  }));
  render(<GiphyGif gif={gif} />);
  expect(screen.getByRole("img").getAttribute("src")).toBe(gif.src);
});
