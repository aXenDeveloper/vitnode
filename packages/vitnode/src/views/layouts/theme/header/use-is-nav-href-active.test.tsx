// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import {
  NavSiblingsContext,
  useIsNavHrefActive,
} from "./use-is-nav-href-active";

const LINKS = ["/", "/recipes", "/recipes/contests", "/blog"].map(href => ({
  href,
}));

const Active = () => {
  const isActive = useIsNavHrefActive();

  return (
    <output>
      {LINKS.filter(({ href }) => isActive(href))
        .map(({ href }) => href)
        .join(" ")}
    </output>
  );
};

it.each([
  ["/recipes", "/recipes"],
  ["/recipes/2", "/recipes"],
  ["/recipes/contests/2", "/recipes/contests"],
  ["/recipes-of-old", ""],
])("marks one link of the menu on %s", async (path, active) => {
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: [path] }),
    routeTree: createRootRoute({
      component: () => (
        <NavSiblingsContext value={LINKS}>
          <Active />
        </NavSiblingsContext>
      ),
      notFoundComponent: () => null,
    }),
  });
  await act(async () => {
    await router.load();
  });
  render(<RouterProvider router={router} />);

  expect((await screen.findByRole("status")).textContent).toBe(active);
});
