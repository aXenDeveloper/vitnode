import type { ContentPublicAttribution } from "@vitnode/api/content/public-attribution";

import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { AuthorAttribution } from "./author-attribution";

it("shows a guest's name as marked text and nothing to follow", () => {
  const { container } = render(
    <AuthorAttribution attribution={{ name: "<b>Kasia</b>", type: "guest" }} />,
  );

  expect(screen.getByText("<b>Kasia</b>")).toBeTruthy();
  expect(screen.getByText("core.global.author.guest_mark")).toBeTruthy();
  expect(container.querySelector("a, b, button, img")).toBeNull();
});

it.each<[ContentPublicAttribution | null, string]>([
  [{ type: "anonymous" }, "anonymous"],
  [{ type: "deleted" }, "deleted"],
  [{ type: "unknown" }, "unknown"],
  // An older record nobody described reads as it always did.
  [null, "deleted"],
])("labels %j", (attribution, key) => {
  render(<AuthorAttribution attribution={attribution} />);

  expect(screen.getByText(`core.global.author.${key}`)).toBeTruthy();
});
