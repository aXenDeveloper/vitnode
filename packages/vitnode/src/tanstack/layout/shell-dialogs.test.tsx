import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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
} from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { sessionQueryOptions } from "../auth/session-query";
import { configureIntl, resetIntlRuntime } from "../i18n";
import { SuspensionGate } from "../moderation/suspension-gate";
import { HeaderSearch } from "../search/header-search";

afterEach(resetIntlRuntime);

const mount = (suspended: boolean) => {
  const labels = Promise.withResolvers<void>();
  configureIntl({
    fetchMessages: async () => {
      await labels.promise;
      return {
        locale: "en",
        messages: { core: { global: {}, search: {}, moderation: {} } },
      };
    },
    i18n: { defaultLocale: "en", locales: [{ code: "en", name: "English" }] },
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  client.setQueryData(sessionQueryOptions().queryKey, {
    user: null,
    suspension: suspended ? { endsAt: null } : null,
  });
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ["/"] }),
    routeTree: createRootRoute({
      component: () => (
        <>
          <button type="button">Before</button>
          <HeaderSearch />
          <SuspensionGate />
        </>
      ),
    }),
  });

  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return labels;
};

it("blocks dismissal of the suspension gate even while its labels are pending", async () => {
  const labels = mount(true);
  const pending = await screen.findByRole("dialog", {
    name: "core.global.loading",
  });
  expect(fireEvent(pending, new Event("cancel", { cancelable: true }))).toBe(
    false,
  );
  fireEvent.keyDown(pending, { key: "/" });
  expect(screen.getAllByRole("dialog")).toHaveLength(1);
  fireEvent.pointerDown(pending, { clientX: -1 });
  expect(pending.hasAttribute("open")).toBe(true);
  await act(async () => labels.resolve());
  const dialog = await screen.findByRole(
    "dialog",
    { name: "core.moderation.account_status.dialog.title" },
    { timeout: 5000 },
  );
  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(screen.getByRole("dialog")).toBe(dialog);
});

it("cancels a cold search and reopens it with keyboard focus", async () => {
  const labels = mount(false);
  const before = await screen.findByRole("button", { name: "Before" });
  before.focus();
  fireEvent.keyDown(before, { key: "/" });
  const pending = screen.getByRole("dialog", {
    name: "core.global.search_dialog.title",
  });
  fireEvent.keyDown(pending, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  before.focus();
  fireEvent.keyDown(before, { key: "k", ctrlKey: true });
  await act(async () => labels.resolve());
  const input = await screen.findByRole("combobox", {}, { timeout: 5000 });
  await waitFor(() => expect(document.activeElement).toBe(input));
  fireEvent.keyDown(input, { key: "Escape" });
  await waitFor(() => expect(document.activeElement).toBe(before));
});
