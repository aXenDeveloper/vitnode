import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createBrowserHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { IntlProvider } from "use-intl";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { MiddlewareConfig } from "./middleware-config";

import {
  middlewareConfigQueryOptions,
  UNKNOWN_MIDDLEWARE_CONFIG,
} from "./middleware-config";
import { SSO_CALLBACK_NAMESPACES } from "./namespaces";
import { normalizeSsoCallbackSearch } from "./route-search";
import { SsoCallbackRouteContent } from "./sso-screen";
import {
  type AuthTransport,
  authTransport,
  resetAuthTransport,
  setAuthTransport,
} from "./transport";

/** Every namespace present, so no provider has to load one. */
const messages = Object.fromEntries([]) as Record<string, unknown>;
for (const namespace of [...SSO_CALLBACK_NAMESPACES, "core.auth.settings"]) {
  let node = messages;
  for (const part of namespace.split(".")) {
    node = (node[part] ??= {}) as Record<string, unknown>;
  }
}

const mount = (
  address: string,
  completeSso: AuthTransport["completeSso"],
  provider = { id: "steam", name: "Steam" },
) => {
  window.history.replaceState(null, "", address);
  setAuthTransport({ ...authTransport(), completeSso });
  const client = new QueryClient();
  client.setQueryData(middlewareConfigQueryOptions().queryKey, {
    ...UNKNOWN_MIDDLEWARE_CONFIG,
    sso: [provider],
  } as unknown as MiddlewareConfig as never);

  const root = createRootRoute({ component: Outlet });
  const callback = createRoute({
    component: () => (
      <SsoCallbackRouteContent
        providerId={provider.id}
        search={callback.useSearch()}
      />
    ),
    getParentRoute: () => root,
    path: `/login/sso/${provider.id}`,
    validateSearch: normalizeSsoCallbackSearch,
  });
  const settings = createRoute({
    component: () => <h1>Connected accounts</h1>,
    getParentRoute: () => root,
    path: "/settings/sso",
  });
  const show = () => {
    const router = createRouter({
      history: createBrowserHistory(),
      routeTree: root.addChildren([callback, settings]),
    });

    return render(
      <React.StrictMode>
        <QueryClientProvider client={client}>
          <IntlProvider locale="en" messages={messages as never} timeZone="UTC">
            <RouterProvider router={router} />
          </IntlProvider>
        </QueryClientProvider>
      </React.StrictMode>,
    );
  };

  return { show };
};

/** Answers the settings callback and records what reaches it. */
const stubConnections = () => {
  const requests: { body: unknown; path: string }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (input, init) => {
      const request = new Request(input, init);
      const { pathname } = new URL(request.url);
      if (!pathname.includes("/users/sso/connections/")) {
        return new Response(null, { status: 404 });
      }
      requests.push({ body: await request.json(), path: pathname });

      return Response.json({ intent: "link", providerId: "steam" });
    }),
  );

  return requests;
};

const DOWN = "core.auth.sso.provider_error.title";

beforeEach(() => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  resetAuthTransport();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

it.each([
  [
    "a signed answer",
    "openid=openid.sig%3Da%252Bb&state=s-1",
    { assertion: { "openid.sig": "a+b" }, providerId: "steam", state: "s-1" },
  ],
  [
    "a code",
    "code=c-1&state=s-1",
    { code: "c-1", providerId: "steam", state: "s-1" },
  ],
])(
  "takes %s out of the address, sends it once and keeps the outcome on screen",
  async (_, search, input) => {
    const completeSso = vi.fn<AuthTransport["completeSso"]>(async () =>
      Promise.resolve({ ok: false, reason: "provider_error" }),
    );
    const entries = window.history.length;
    const { show } = mount(`/login/sso/steam?${search}`, completeSso);

    show();
    expect(await screen.findByText(DOWN)).toBeTruthy();

    expect(window.location.href).toMatch(/\/login\/sso\/steam$/);
    expect(window.history.length).toBe(entries);
    window.dispatchEvent(new Event("focus"));
    await waitFor(() => {
      expect(screen.getByText(DOWN)).toBeTruthy();
    });
    expect(completeSso.mock.calls).toEqual([[input]]);
  },
);

it("sends nothing again when the screen mounts anew with the same answer", async () => {
  const completeSso = vi.fn<AuthTransport["completeSso"]>(async () =>
    Promise.resolve({ ok: false, reason: "provider_error" }),
  );
  const address = "/login/sso/steam?openid=openid.sig%3Da&state=s-1";
  const { show } = mount(address, completeSso);

  const first = show();
  await screen.findByText(DOWN);
  first.unmount();
  window.history.replaceState(null, "", address);
  show();

  expect(await screen.findByText(DOWN)).toBeTruthy();
  expect(completeSso).toHaveBeenCalledOnce();
});

it.each([
  [
    "Steam",
    { id: "steam", name: "Steam" },
    `openid=openid.sig%3Da&state=cl_${"a".repeat(39)}A`,
  ],
  [
    "OAuth",
    { id: "google", name: "Google" },
    `code=c-1&state=ci_${"a".repeat(39)}A`,
  ],
])(
  "signs in with %s when the state starts like a settings one",
  async (_, provider, search) => {
    const connections = stubConnections();
    const completeSso = vi.fn<AuthTransport["completeSso"]>(async () =>
      Promise.resolve({ ok: false, reason: "provider_error" }),
    );

    mount(`/login/sso/${provider.id}?${search}`, completeSso, provider).show();

    // The failed sign-in ends the attempt: nothing falls back to the settings.
    expect(await screen.findByText(DOWN)).toBeTruthy();
    expect(completeSso).toHaveBeenCalledOnce();
    expect(completeSso.mock.calls[0]?.[0]).toMatchObject({
      providerId: provider.id,
      state: new URLSearchParams(search).get("state"),
    });
    expect(connections).toEqual([]);
  },
);

it("connects an account started from settings, and never signs in", async () => {
  const connections = stubConnections();
  const completeSso = vi.fn<AuthTransport["completeSso"]>();
  const state = `cl_${"0a".repeat(32)}`;

  mount(
    `/login/sso/steam?openid=openid.sig%3Da&state=${state}`,
    completeSso,
  ).show();

  expect(
    await screen.findByRole("heading", { name: "Connected accounts" }),
  ).toBeTruthy();
  expect(connections).toEqual([
    {
      body: { assertion: { "openid.sig": "a" }, state },
      path: expect.stringMatching(
        /\/users\/sso\/connections\/steam\/callback$/,
      ),
    },
  ]);
  expect(completeSso).not.toHaveBeenCalled();
});

it.each([
  { answer: "code=authorization-code", code: "authorization-code" },
  { answer: "error=access_denied", code: undefined },
])(
  "sends a permission update answered with $answer exactly once",
  async ({ answer, code }) => {
    const state = "iu_" + "1".repeat(64);
    const completeSso = vi.fn<AuthTransport["completeSso"]>();
    const calls: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (input, init) => {
        const request = new Request(input, init);
        if (request.method === "POST") {
          calls.push({
            body: await request.json(),
            path: new URL(request.url).pathname,
          });
        }
        return Response.json({ success: Boolean(code) });
      }),
    );

    mount(`/login/sso/steam?state=${state}&${answer}`, completeSso).show();

    expect(await screen.findByText("Connected accounts")).toBeTruthy();
    expect(calls).toEqual([
      {
        body: { provider: "steam", state, ...(code ? { code } : {}) },
        path: expect.stringMatching(/\/core\/integrations\/callback$/),
      },
    ]);
    expect(completeSso).not.toHaveBeenCalled();
    expect(window.location.search).toBe("");
  },
);
