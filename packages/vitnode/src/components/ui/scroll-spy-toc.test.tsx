import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { ScrollSpyToc } from "./scroll-spy-toc";

const headings = [
  { id: "intro", level: 2, title: "Introduction" },
  { id: "details", level: 3, title: "Details" },
] as const;

it("highlights one current section and preserves native anchor links", () => {
  const page = document.createElement("div");
  page.innerHTML = renderToStaticMarkup(
    <ScrollSpyToc
      activeId="intro"
      lastActiveId="details"
      headings={headings}
    />,
  );
  expect(page.querySelectorAll('[aria-current="location"]')).toHaveLength(1);
  expect(page.querySelector("[aria-current]")?.getAttribute("href")).toBe(
    "#intro",
  );
  expect(page.querySelector('[data-level="3"]')?.getAttribute("href")).toBe(
    "#details",
  );
});

it("renders no empty list or stale current link", () => {
  expect(renderToStaticMarkup(<ScrollSpyToc headings={[]} />)).toBe("");
  expect(
    renderToStaticMarkup(<ScrollSpyToc activeId="gone" headings={headings} />),
  ).not.toContain("aria-current");
});
