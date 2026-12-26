import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import type { IntegrationItem } from "./contract";

import { OtherAccounts, providerAccessActions } from "./panel";

const { request } = vi.hoisted(() => ({
  request: vi.fn<() => Promise<Response>>(),
}));

vi.mock("@/tanstack/fetcher", () => ({ fetcher: request }));

const item: IntegrationItem = {
  active: false,
  configured: true,
  consented: false,
  permission: "roles",
  plugin: "community",
  provider: "discord",
};

afterEach(() => {
  cleanup();
  request.mockReset();
});

it("keeps sign-in controls usable and retries just the integration section", async () => {
  request
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ items: [item] }));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <button type="button">Sign in</button>
      <OtherAccounts signInProviderIds={[]} userId={7} />
    </QueryClientProvider>,
  );
  const error = await screen.findByRole("alert");
  expect(screen.getByRole("button", { name: "Sign in" })).toBeTruthy();
  fireEvent.click(within(error).getByRole("button"));
  expect(
    await screen.findByRole("button", { name: /update\.aria$/ }),
  ).toBeTruthy();
  expect(screen.queryByText(item.plugin)).toBeNull();
  expect(request).toHaveBeenCalledTimes(2);
});

it("does not offer a retry when access is forbidden", async () => {
  request.mockResolvedValueOnce(new Response(null, { status: 403 }));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <OtherAccounts signInProviderIds={[]} userId={7} />
    </QueryClientProvider>,
  );
  const error = await screen.findByRole("alert");
  expect(within(error).queryByRole("button")).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
});

it.each([
  ["a connected account that misses a permission", true, {}, ["update"]],
  ["a connected account with every permission", true, { active: true }, []],
  ["an account with only its Connect button to offer", false, {}, []],
  [
    "an account plugins use without signing in",
    false,
    { active: true, consented: true },
    ["remove"],
  ],
  ["a provider that isn't set up", true, { configured: false }, []],
])("offers %s the right buttons", (_, isConnected, state, expected) => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      {providerAccessActions({
        isConnected,
        isSignIn: true,
        items: [{ ...item, ...state }],
        providerId: "discord",
        providerName: "Discord",
      })}
    </QueryClientProvider>,
  );
  expect(
    screen
      .queryAllByRole("button")
      .map(button => /(\w+)\.action$/.exec(button.textContent ?? "")?.[1]),
  ).toEqual(expected);
});
