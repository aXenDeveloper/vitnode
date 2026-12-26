import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";

import { TextReveal } from "./text-animation";

it("keeps a headline visible before hydration, including repeated words", () => {
  const text = "Go go go";
  const html = renderToString(<TextReveal split="char" text={text} />);
  const root = new DOMParser().parseFromString(html, "text/html");
  const line = root.querySelector('[aria-hidden="true"]');
  expect(line?.textContent).toBe(text);
  for (const unit of line?.querySelectorAll("span") ?? []) {
    expect(unit.style.opacity).not.toBe("0");
  }
});
