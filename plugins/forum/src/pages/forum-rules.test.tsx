import { renderToStaticMarkup } from "react-dom/server";
import { IntlProvider } from "use-intl";
import { expect, it } from "vitest";

import en from "@/locales/en.json";

import { ForumRules } from "./forum-rules";

const render = (rules: string | null, canRead = true) =>
  renderToStaticMarkup(
    <IntlProvider locale="en" messages={en}>
      <ForumRules forum={{ id: 1, access: { canRead }, metadata: { rules } }} />
    </IntlProvider>,
  );

it("omits the disclosure when there are no readable rules", () => {
  expect(render(null)).toBe("");
  expect(render("   ")).toBe("");
  expect(render("Staff only", false)).toBe("");
});

it("keeps line breaks and treats markup as literal forum rules", () => {
  expect(render("One\n<b>Two</b>")).toContain("One\n&lt;b&gt;Two&lt;/b&gt;");
});
