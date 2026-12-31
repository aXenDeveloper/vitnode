import { HouseIcon } from "@phosphor-icons/react/ssr";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  HeaderNavChildItem,
  HeaderNavItem,
  MobileNavBarItem,
} from "../header-nav";

import { MobileNavBar } from "./mobile-nav-bar";

const items: HeaderNavChildItem[] = [
  { href: "/", icon: HouseIcon, id: "1", label: "Home" },
  { href: "/blog", id: "2", label: "Blog" },
];

const rest: HeaderNavItem[] = [
  {
    href: "/community",
    id: "3",
    items: [{ href: "/community/rules", id: "31", label: "Rules" }],
    label: "Community",
  },
  { href: "/docs", id: "4", label: "Docs" },
];

const mount = async ({
  menu = rest,
  path = "/",
  shown = items,
}: {
  menu?: HeaderNavItem[];
  path?: string;
  shown?: MobileNavBarItem[];
} = {}) => {
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: [path] }),
    routeTree: createRootRoute({
      component: () => (
        <>
          <p>page</p>
          <MobileNavBar items={shown} menuNavigation={menu} />
        </>
      ),
    }),
  });

  await act(async () => {
    await router.load();
  });
  render(<RouterProvider router={router} />);
};

const menuTab = async () =>
  await screen.findByRole("button", { name: "core.global.mobile_nav.menu" });

const openMenu = async () => {
  const trigger = await menuTab();
  await act(async () => {
    fireEvent.click(trigger);
    await vi.dynamicImportSettled();
  });
};

describe("the mobile tab bar", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        disconnect() {}
        observe() {}
      },
    );
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({
        addEventListener: vi.fn(),
        addListener: vi.fn(),
        matches: false,
        removeEventListener: vi.fn(),
        removeListener: vi.fn(),
      })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders both a configured Duotone component and a saved icon by ID", async () => {
    await mount({ shown: [items[0], { ...items[1], icon: "book-open" }] });

    const home = await screen.findByRole("link", { name: /Home/ });
    expect(home.querySelector('svg path[opacity="0.2"]')).not.toBeNull();
    const blog = screen.getByRole("link", { name: "Blog" });
    await waitFor(() => {
      expect(
        blog.querySelector('svg.phosphor-book-open path[opacity="0.2"]'),
      ).not.toBeNull();
    });
  });

  it("mounts a prepared action inside the tap so the keyboard can open", async () => {
    await mount({
      shown: [
        {
          id: "action",
          label: "Search",
          icon: HouseIcon,
          action: {
            panel: ({ Title }) => (
              <>
                <Title>Search</Title>
                <input aria-label="Query" ref={input => input?.focus()} />
              </>
            ),
            useStatus: () => ({}),
          },
        },
      ],
    });
    const trigger = await screen.findByRole("button", { name: "Search" });
    fireEvent.pointerDown(trigger);
    await vi.dynamicImportSettled();

    fireEvent.click(trigger);

    expect(document.activeElement).toBe(screen.getByRole("textbox"));
  });

  it("keeps actions in the hidden desktop bar cold until the user interacts", async () => {
    const prepare = vi.fn();
    const idle = vi.fn();
    vi.stubGlobal("requestIdleCallback", idle);
    await mount({
      shown: [
        {
          id: "action",
          label: "Search",
          icon: HouseIcon,
          action: {
            panel: () => null,
            usePrepare: () => prepare,
            useStatus: () => ({}),
          },
        },
      ],
    });
    const button = await screen.findByRole("button", { name: "Search" });

    expect(idle).not.toHaveBeenCalled();
    expect(prepare).not.toHaveBeenCalled();
    fireEvent.pointerDown(button);
    expect(prepare).toHaveBeenCalledOnce();
  });

  it("marks the tab of the current section", async () => {
    await mount({ path: "/blog/first-post" });

    expect(
      (await screen.findByRole("link", { name: "Blog" })).getAttribute(
        "aria-current",
      ),
    ).toBe("page");
    expect(
      screen.getByRole("link", { name: /Home/ }).getAttribute("aria-current"),
    ).toBeNull();
  });

  it("matches the home tab only on the home page", async () => {
    await mount({ path: "/" });

    expect(
      (await screen.findByRole("link", { name: /Home/ })).getAttribute(
        "aria-current",
      ),
    ).toBe("page");
  });

  it("ends with a Menu tab that opens the rest of the header menu", async () => {
    await mount();

    await openMenu();
    const drawer = await screen.findByRole("dialog");

    expect(within(drawer).getByRole("link", { name: "Docs" })).toBeTruthy();
    expect(within(drawer).getByRole("link", { name: "Rules" })).toBeTruthy();
    expect(within(drawer).queryByRole("link", { name: "Blog" })).toBeNull();
  });

  it("closes the menu once a link in it is followed", async () => {
    await mount();

    await openMenu();
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("link", {
        name: "Docs",
      }),
    );

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });

  it("lights the Menu tab on a page that lives in the menu", async () => {
    await mount({ path: "/docs" });

    expect((await menuTab()).getAttribute("data-current")).toBe("true");
  });

  it("drops the Menu tab when nothing is left for it", async () => {
    await mount({ menu: [] });

    await screen.findByRole("link", { name: "Blog" });

    expect(screen.queryByRole("button")).toBeNull();
  });

  it("keeps the tab list to list items", async () => {
    await mount();

    const list = await screen.findByRole("list");

    expect([...list.children].map(child => child.tagName)).toEqual([
      "LI",
      "LI",
      "LI",
    ]);
  });

  it("renders nothing without items", async () => {
    await mount({ shown: [] });

    await screen.findByText("page");
    expect(screen.queryByRole("navigation")).toBeNull();
  });
});
