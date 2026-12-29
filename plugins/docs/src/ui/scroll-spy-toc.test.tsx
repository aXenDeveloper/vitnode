import { TOCProvider } from "fumadocs-ui/components/toc";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { ScrollSpyToc } from "./scroll-spy-toc";

it("renders the localized outline before hydration without guessing the active section", () => {
  const html = renderToStaticMarkup(
    <TOCProvider
      single
      toc={[
        { depth: 2, title: "Wstęp", url: "#wstep" },
        { depth: 3, title: <code>setup</code>, url: "#setup" },
      ]}
    >
      <ScrollSpyToc label="Na tej stronie" />
    </TOCProvider>,
  );

  expect(html).toContain('aria-label="Na tej stronie"');
  expect(html.match(/href="[^"]+"/g)).toEqual([
    'href="#wstep"',
    'href="#setup"',
  ]);
  expect(html).toContain("<code>setup</code>");
  expect(html).not.toContain("aria-current");
});

it("omits the navigation landmark for a page without headings", () => {
  expect(
    renderToStaticMarkup(
      <TOCProvider toc={[]}>
        <ScrollSpyToc label="On this page" />
      </TOCProvider>,
    ),
  ).toBe("");
});
