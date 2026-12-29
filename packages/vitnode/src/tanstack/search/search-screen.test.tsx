import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createBrowserHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { configureIntl, resetIntlRuntime } from "../i18n";
import {
  normalizeSearchRouteSearch,
  searchRouteFeedParams,
} from "./route-search";
import { SearchRouteContent } from "./search-screen";

const LOADER_MS = 300;

const mount = async () => {
  window.history.replaceState({}, "", "/search");
  const root = createRootRoute();
  const route = createRoute({
    component: () => <SearchRouteContent {...route.useLoaderData()} />,
    getParentRoute: () => root,
    loader: async ({ deps }) => {
      await new Promise(resolve => setTimeout(resolve, LOADER_MS));

      return {
        description: "",
        params: searchRouteFeedParams(deps),
        title: "Search",
      };
    },
    loaderDeps: ({ search }) => search,
    path: "/search",
    validateSearch: normalizeSearchRouteSearch,
  });
  const router = createRouter({
    history: createBrowserHistory(),
    routeTree: root.addChildren([route]),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await wait(LOADER_MS * 3);

  return router;
};

const wait = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

const box = () => screen.getByRole<HTMLInputElement>("searchbox");

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Promise.resolve(
        Response.json({
          edges: [],
          pageInfo: { endCursor: null, hasNextPage: false, totalCount: 0 },
          types: {},
        }),
      ),
    ),
  );
  configureIntl({
    fetchMessages: async () =>
      await Promise.resolve({ locale: "en", messages: {} }),
    i18n: { defaultLocale: "en", locales: [{ code: "en", name: "English" }] },
  });
});

afterEach(() => {
  resetIntlRuntime();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("SearchRouteContent", () => {
  it("keeps the box and its focus while the typed term reaches the URL", async () => {
    await mount();
    const input = box();
    input.focus();
    fireEvent.change(input, { target: { value: "hello " } });

    // Past the debounce, with the loader still holding the old term.
    await wait(600);
    expect(window.location.search).toContain("search=hello");
    expect(box()).toBe(input);
    expect(input.value).toBe("hello ");

    await wait(LOADER_MS * 2);
    expect(box()).toBe(input);
    expect(input.value).toBe("hello ");
    expect(document.activeElement).toBe(input);
  });

  it("starts over on a term the box did not type", async () => {
    const router = await mount();
    fireEvent.change(box(), { target: { value: "hello" } });
    await wait(LOADER_MS * 4);

    await act(async () => {
      void router.navigate({ href: "/search?search=other" });
      await vi.advanceTimersByTimeAsync(LOADER_MS * 2);
    });

    expect(box().value).toBe("other");
  });
});
