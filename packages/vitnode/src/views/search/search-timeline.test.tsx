import { act, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { IntlProvider } from "use-intl";
import { expect, it } from "vitest";

import type { SearchResultItem } from "./types";

import { classifySearchFeedHref } from "./search-feed-primitives";
import { SearchTimeline } from "./search-timeline";

it.each([
  ["/forum/topic-1", "internal"],
  ["/blog/żółć", "internal"],
  ["https://example.test/a", "external"],
  ["//example.test", "external"],
  ["javascript:alert(1)", "unsafe"],
  [" \tJaVa\nScRiPt:alert(1)", "unsafe"],
  ["da\u0000ta:text/html,test", "unsafe"],
])("classifies indexed destination %j as %s", (href, kind) => {
  expect(classifySearchFeedHref(href)).toBe(kind);
});

const hit = (id: number, createdAt: Date | string): SearchResultItem => ({
  id,
  createdAt,
  author: null,
  authorId: null,
  authors: [],
  containerId: null,
  containerType: null,
  content: "",
  image: null,
  isHidden: false,
  isPublic: true,
  itemId: id,
  itemType: "blog.post",
  languageCode: "en",
  metadata: {},
  pluginId: "@vitnode/blog",
  score: null,
  title: "Post " + id,
  url: null,
});

it("keeps local midnight and repeated relevance days in source order", () => {
  const items = [
    hit(1, "2026-03-29T22:30:00Z"),
    hit(2, new Date("2026-03-29T21:30:00Z")),
    hit(3, "2026-03-29T22:15:00Z"),
  ];
  const renderDays = (timeZone: string) => {
    const html = renderToString(
      <IntlProvider
        locale="en"
        now={new Date("2026-03-30T12:00:00Z")}
        timeZone={timeZone}
      >
        <SearchTimeline chronological={false} items={items} />
      </IntlProvider>,
    );
    const root = new DOMParser().parseFromString(html, "text/html");
    expect(root.querySelector("h2 button")).toBeNull();
    return Array.from(root.querySelectorAll("h2 time"), time =>
      time.getAttribute("datetime"),
    );
  };
  expect(renderDays("Europe/Warsaw")).toEqual([
    "2026-03-30",
    "2026-03-29",
    "2026-03-30",
  ]);
  expect(renderDays("UTC")).toEqual(["2026-03-29"]);
});
it("hydrates in place and shows the hidden-result label on keyboard focus", async () => {
  const items = [
    { ...hit(1, "2026-03-29T22:30:00Z"), isHidden: true },
    hit(2, "2026-03-28T22:30:00Z"),
  ];
  const timeline = (
    <IntlProvider
      locale="en"
      timeZone="UTC"
      now={new Date("2026-03-30T00:00:00Z")}
    >
      <SearchTimeline chronological items={items} />
    </IntlProvider>
  );
  const container = document.body.appendChild(document.createElement("div"));
  container.innerHTML = renderToString(timeline);
  const original = container.querySelector("h2 button");
  expect(original).toBeTruthy();
  const view = render(timeline, { container, hydrate: true });
  expect(container.querySelector("h2 button")).toBe(original);
  const hidden = screen.getByRole("img", { name: "core.search.hidden" });
  await act(async () => hidden.focus());
  expect(screen.getByText("core.search.hidden")).toBeTruthy();
  view.unmount();
  container.remove();
});
