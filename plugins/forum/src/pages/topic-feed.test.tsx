// @vitest-environment jsdom
import { createRoot, type Root } from "react-dom/client";
import { IntlProvider } from "use-intl";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import en from "@/locales/en.json";

import { FeedEnd } from "./topic-feed";

type Feed = React.ComponentProps<typeof FeedEnd>["feed"];

let root: Root;
let container: HTMLElement;

beforeEach(() => {
  // The end of the feed is on screen the whole time.
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: (entries: object[]) => void) {
        this.observe = () => {
          callback([{ isIntersecting: true }]);
        };
      }
      disconnect = () => undefined;
      observe: () => void;
    },
  );
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  root.unmount();
  container.remove();
  vi.unstubAllGlobals();
});

it("stops loading on scroll after a failed page until the reader retries", async () => {
  const fetchNextPage = vi.fn();
  const feed = {
    data: { pageParams: [1], pages: [{}] },
    fetchNextPage,
    hasNextPage: true,
    isFetchingNextPage: false,
    isFetchNextPageError: false,
  } as unknown as Feed;
  const render = (next: Partial<Feed>) => {
    root.render(
      <IntlProvider locale="en" messages={en}>
        <FeedEnd feed={{ ...feed, ...next }} loaded={25} withForum />
      </IntlProvider>,
    );
  };

  render({});
  await vi.waitFor(() => {
    expect(fetchNextPage).toHaveBeenCalledTimes(1);
  });
  render({ isFetchingNextPage: true });
  await vi.waitFor(() => {
    expect(container.querySelector("button")).toBeNull();
  });
  render({ isFetchNextPageError: true });
  await vi.waitFor(() => {
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
  });
  expect(fetchNextPage).toHaveBeenCalledTimes(1);

  container.querySelector("button")?.click();
  expect(fetchNextPage).toHaveBeenCalledTimes(2);
});
