import type { FollowPreferencesView } from "@vitnode/api/lib/notifications/follow";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { toast } from "sonner";
import {
  afterEach,
  aroundEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type { AuthUser } from "@/tanstack/auth/state";
import type { NotificationPreferencesView } from "@/views/notifications/notifications-query";

import { runInStartRequest } from "@/tests/start-request";
import {
  followPreferencesQueryKey,
  notificationPreferencesQueryKey,
} from "@/views/notifications/notifications-query";

import { sessionQueryOptions } from "../auth/session-query";
import { NotificationSettingsPanel } from "./settings-screen";

const API_ORIGIN = "http://api.test";
const USER_ID = 7;
const NS = "core.auth.settings.notifications";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json" },
    status,
  });

const FOLLOW: FollowPreferencesView = {
  autoFollowOnReply: false,
  defaultDelivery: { email: "none", inApp: true },
  followEmailEnabled: false,
};

const PREFERENCES: NotificationPreferencesView = {
  followEmailEnabled: false,
  push: { devices: 0, enabled: false, previews: true },
  types: [
    {
      category: "forum",
      categoryLabel: "Forum",
      defaultEmail: "daily",
      description: null,
      emailModes: ["none", "daily"],
      icon: null,
      id: "forum.reply",
      inAppAvailable: true,
      label: "Replies",
      locked: false,
      mandatory: false,
      pluginId: "@vitnode/forum",
      pushAvailable: false,
      value: { email: "none", inApp: true, push: false },
    },
  ],
};

const fetchMock = vi.fn(
  async (url: RequestInfo | URL, init?: RequestInit) =>
    await Promise.resolve(
      new URL(url instanceof Request ? url.url : url).pathname.endsWith(
        "/follow-preferences",
      ) && init?.method?.toUpperCase() === "PUT"
        ? json(200, {
            ...(JSON.parse(String(init.body)) as object),
            followEmailEnabled: false,
          })
        : json(200, {}),
    ),
);

const sent = (method: string) =>
  fetchMock.mock.calls
    .filter(([, init]) => init?.method?.toUpperCase() === method)
    .map(([url, init]) => ({
      body: JSON.parse(String(init?.body)) as unknown,
      path: new URL(url instanceof Request ? url.url : url).pathname,
    }));

const mount = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  queryClient.setQueryData(sessionQueryOptions().queryKey, {
    user: { email: "test@test.com", id: USER_ID } as AuthUser,
  });
  queryClient.setQueryData(
    notificationPreferencesQueryKey(USER_ID),
    PREFERENCES,
  );
  queryClient.setQueryData(followPreferencesQueryKey(USER_ID), FOLLOW);
  const router = createRouter({
    history: createMemoryHistory({
      initialEntries: ["/settings/notifications"],
    }),
    routeTree: createRootRoute({
      component: () => (
        <React.Suspense>
          <NotificationSettingsPanel userId={USER_ID} />
        </React.Suspense>
      ),
    }),
  });

  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
};

aroundEach(async runTest => {
  await runInStartRequest(`${API_ORIGIN}/settings/notifications`, runTest);
});

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubEnv("VITNODE_API_URL", API_ORIGIN);
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("NotificationSettingsPanel - follows", () => {
  it("unmutes follow email together with the email switch", async () => {
    mount();
    expect((await screen.findByRole("alert")).textContent).toContain(
      `${NS}.follow.email_muted`,
    );

    fireEvent.click(
      screen.getByRole("switch", { name: `${NS}.channels.email.title` }),
    );

    await waitFor(() => {
      expect(sent("PUT")).toStrictEqual([
        {
          body: {
            followEmailEnabled: true,
            types: { "forum.reply": { email: "daily" } },
          },
          path: "/api/@vitnode/core/notifications/preferences",
        },
      ]);
    });
    expect(screen.queryByText(`${NS}.follow.email_muted`)).toBeNull();
  });

  it("saves the follow defaults with a change and says so", async () => {
    const success = vi.spyOn(toast, "success");
    mount();

    fireEvent.click(
      await screen.findByRole("switch", { name: `${NS}.follow.auto_follow` }),
    );

    await waitFor(() => {
      expect(success).toHaveBeenCalledWith(`${NS}.saved`, {
        description: `${NS}.follow.saved_desc`,
      });
    });
    expect(sent("PUT")).toStrictEqual([
      {
        body: {
          autoFollowOnReply: true,
          defaultDelivery: { email: "none", inApp: true },
        },
        path: "/api/@vitnode/core/notifications/follow-preferences",
      },
    ]);
    expect(
      screen
        .getByRole("switch", { name: `${NS}.follow.auto_follow` })
        .getAttribute("aria-checked"),
    ).toBe("true");
  });
});
