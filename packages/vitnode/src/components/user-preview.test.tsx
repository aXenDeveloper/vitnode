import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterContextProvider,
} from "@tanstack/react-router";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";

import { configureIntl, resetIntlRuntime } from "@/tanstack/i18n";
import { userProfileQueryKey } from "@/views/profile/profile-query";

import { lazyDrawer } from "./lazy-drawer";
import { UserPreview } from "./user-preview";
// The preview loads these on demand. Loaded here first, so that a busy machine
// doesn't spend the test's time limit on compiling them.
import "./user-preview-card";
import "./user-preview-drawer";

afterEach(() => {
  vi.unstubAllGlobals();
  resetIntlRuntime();
});

it("hydrates the profile link into a touch trigger, restores focus and closes on navigation", async () => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("pointer: coarse"),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      disconnect() {}
      observe() {}
    },
  );
  const labels = Promise.withResolvers<void>();
  configureIntl({
    fetchMessages: async () => {
      await labels.promise;
      return { locale: "en", messages: { core: { global: {}, profile: {} } } };
    },
    i18n: { defaultLocale: "en", locales: [{ code: "en", name: "English" }] },
  });
  const client = new QueryClient();
  client.setQueryData(userProfileQueryKey("ada"), { nameCode: "ada" });
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ["/"] }),
    routeTree: createRootRoute(),
  });
  await router.load();
  const preview = (
    <QueryClientProvider client={client}>
      <RouterContextProvider router={router}>
        <UserPreview nameCode="ada">Ada</UserPreview>
      </RouterContextProvider>
    </QueryClientProvider>
  );

  const container = document.body.appendChild(document.createElement("div"));
  container.innerHTML = renderToString(preview);
  expect(container.querySelector("a")?.getAttribute("href")).toBe("/users/ada");
  render(preview, { container, hydrate: true });
  const trigger = await screen.findByRole("button", { name: "Ada" });
  await act(async () => {
    fireEvent.pointerDown(trigger);
    fireEvent.click(trigger);
    await vi.dynamicImportSettled();
  });
  const drawer = await screen.findByRole("dialog");
  expect(trigger.getAttribute("aria-controls")).toBe(drawer.id);
  fireEvent.keyDown(drawer, { key: "Escape" });
  await waitFor(() => expect(document.activeElement).toBe(trigger));
  fireEvent.click(trigger);
  await screen.findByRole("dialog");
  await act(async () => {
    await router.navigate({ to: "/", hash: "next" });
  });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
});

it("retries a failed drawer preload on the next tap", async () => {
  const load = vi
    .fn(async () => () => <div>Ready</div>)
    .mockRejectedValueOnce(new Error("offline"));
  const { Drawer, prepare } = lazyDrawer(load);
  await act(async () => prepare());
  await act(async () => {
    render(<Drawer />);
  });
  expect(screen.getByText("Ready")).toBeTruthy();
  expect(load).toHaveBeenCalledTimes(2);
});
