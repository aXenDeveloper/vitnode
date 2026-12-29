import type { Context } from "hono";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DiscordSSOApiPlugin } from "@/adapters/sso/discord";
import { core_users_sso } from "@/database/users";
import { createMemoryDb } from "@/tests/memory-db";

import { integrationClient } from "./client";
import { consentService } from "./consent";
import { IntegrationAuthorizationError } from "./provider";
import { collectIntegrations } from "./registry";
import { integrationStore } from "./store";

const servers = {
  provider: "discord",
  permission: "servers",
  operations: ["listGuilds"],
} as const;
const roles = {
  provider: "discord",
  permission: "roles",
  operations: ["getGuildMember"],
} as const;
type Installed = Parameters<typeof collectIntegrations>[0];
const forum: Installed = [{ pluginId: "forum", integrations: [servers] }];
const forumWithRoles: Installed = [
  { pluginId: "forum", integrations: [servers, roles] },
];
const token = {
  providerAccountId: "123",
  scopes: ["guilds", "identify"],
  accessToken: "secret",
  refreshToken: "refresh",
  expiresAt: Date.now() + 3_600_000,
};

const setup = () => {
  const { db } = createMemoryDb();
  const adapter = DiscordSSOApiPlugin({
    clientId: "example",
    clientSecret: "example",
  });
  if (!adapter.integration) throw new Error("Missing adapter");
  const exchange = vi
    .spyOn(adapter.integration, "exchange")
    .mockResolvedValue(token);
  const refresh = vi
    .spyOn(adapter.integration, "refresh")
    .mockResolvedValue(token);
  const revoke = vi
    .spyOn(adapter.integration, "revoke")
    .mockResolvedValue(undefined);
  const operation = adapter.integration.operations.listGuilds;
  if (!operation) throw new Error("Missing operation");
  const execute = vi.spyOn(operation, "execute").mockResolvedValue([]);
  const core = {
    integrations: collectIntegrations(forum, [adapter]),
    authorization: { cookieName: "session" },
  };
  /** What a deploy with other plugins, or without the provider, declares. */
  const install = (plugins: Installed, adapters = [adapter]) => {
    core.integrations = collectIntegrations(plugins, adapters);
  };
  const emit = vi.fn();
  const context = (plugin = "forum", session = "alice") => {
    const values: Record<string, unknown> = {
      user: { id: 7, language: "en" },
      plugin: { id: plugin },
      core,
      db,
      events: { emit },
    };
    return {
      get: (name: string) => values[name],
      req: {
        raw: {
          headers: new Headers({ cookie: `session=${session}` }),
        },
      },
    } as unknown as Context;
  };
  const c = context();
  const user = consentService(c);
  const store = integrationStore(c);
  const request = async () => {
    const { url } = await user.update("discord");
    if (!url) throw new Error("Expected redirect");
    const params = new URL(url).searchParams;
    return {
      state: params.get("state") ?? "",
      provider: "discord",
      code: "one",
      scopes: params.get("scope"),
    };
  };
  const connect = async () => {
    expect(await user.callback(await request())).toEqual({ success: true });
  };
  return {
    user,
    install,
    connect,
    request,
    exchange,
    refresh,
    revoke,
    execute,
    store,
    context,
    db,
    emit,
  };
};

beforeEach(() => {
  vi.stubEnv("VITNODE_OAUTH_SECRET", "synthetic_integration_tests_only_secret");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("Integration Engine", () => {
  it("denies unknown providers and permissions of another plugin", async () => {
    const { user, install, context } = setup();
    await expect(user.update("google")).rejects.toMatchObject({ status: 403 });
    expect(() => integrationClient(context(), "awards")).toThrow();
    expect((await user.list()).items).toEqual([
      {
        active: false,
        configured: true,
        consented: false,
        permission: "servers",
        plugin: "forum",
        provider: "discord",
      },
    ]);
    install([]);
    await expect(user.update("discord")).rejects.toMatchObject({ status: 403 });
  });
  it("rejects expired codes without discarding existing permissions", async () => {
    const { user, exchange, request, install, connect } = setup();
    await connect();
    install(forumWithRoles);
    exchange.mockRejectedValueOnce(new IntegrationAuthorizationError());
    const attempt = await request();
    expect(await user.callback(attempt)).toEqual({ success: false });
    expect(
      (await user.list()).items.find(row => row.permission === "servers")
        ?.active,
    ).toBe(true);
    await expect(user.callback(attempt)).rejects.toMatchObject({ status: 400 });
  });
  it("keeps local revocation available when the adapter is removed", async () => {
    const { user, install, connect, revoke } = setup();
    await connect();
    install(forum, []);
    expect((await user.list()).items[0]).toMatchObject({
      active: false,
      configured: false,
      consented: true,
    });
    await user.remove("discord");
    expect((await user.list()).items[0]?.consented).toBe(false);
    expect(revoke).not.toHaveBeenCalled();
  });
  it("binds a single-use answer to this session before exchanging the code", async () => {
    const { request, exchange, context, user } = setup();
    const attempt = await request();
    await expect(
      consentService(context("forum", "other")).callback(attempt),
    ).rejects.toMatchObject({ status: 400 });
    await expect(user.callback(attempt)).rejects.toMatchObject({ status: 400 });
    expect(exchange).not.toHaveBeenCalled();
  });
  it("rejects cancellation, missing scopes and a different linked provider identity", async () => {
    const { user, db, request, exchange, store } = setup();
    const cancelled = await request();
    expect(await user.callback({ ...cancelled, code: undefined })).toEqual({
      success: false,
    });
    exchange.mockResolvedValueOnce({ ...token, scopes: ["identify"] });
    expect(await user.callback(await request())).toEqual({
      success: false,
    });
    await db
      .insert(core_users_sso)
      .values({ providerId: "discord", providerAccountId: "456", userId: 7 });
    expect(await user.callback(await request())).toEqual({
      success: false,
    });
    expect((await store.list(7)).grants).toEqual([]);
  });
  it("keeps working permissions when another consent returns narrower scopes", async () => {
    const { user, connect, install, request, exchange, context } = setup();
    await connect();
    install(forumWithRoles);
    const pending = await request();
    exchange.mockResolvedValueOnce({
      ...token,
      scopes: ["identify", "guilds.members.read"],
    });
    expect(await user.callback(pending)).toEqual({ success: false });
    const client = integrationClient(context(), "forum");
    expect(await client.hasPermission("servers")).toBe(true);
    expect(await client.hasPermission("roles")).toBe(false);
  });
  it("updates every permission of a provider at once, and removes them together", async () => {
    const {
      user,
      connect,
      install,
      revoke,
      context,
      execute,
      exchange,
      request,
      emit,
    } = setup();
    await connect();
    install([...forum, { pluginId: "awards", integrations: [servers] }]);
    const awards = integrationClient(context("awards"), "awards");
    expect(await awards.hasPermission("servers")).toBe(false);
    await expect(
      awards.execute("servers", "listGuilds", {}),
    ).rejects.toMatchObject({ status: 403 });
    expect(await user.update("discord")).toEqual({ url: null });
    expect(await awards.execute("servers", "listGuilds", {})).toEqual([]);
    expect(execute).toHaveBeenCalledTimes(1);

    install([
      ...forumWithRoles,
      { pluginId: "awards", integrations: [servers] },
    ]);
    const pending = await request();
    expect(pending.scopes?.split(" ").sort()).toEqual([
      "guilds",
      "guilds.members.read",
      "identify",
    ]);
    exchange.mockResolvedValueOnce({
      ...token,
      scopes: ["identify", "guilds", "guilds.members.read"],
    });
    expect(await user.callback(pending)).toEqual({ success: true });
    expect((await user.list()).items.map(item => item.active)).toEqual([
      true,
      true,
      true,
    ]);
    await expect(
      awards.execute("servers", "getGuildMember", { guildId: "1" }),
    ).rejects.toMatchObject({ status: 403 });

    await user.remove("discord");
    expect(revoke).toHaveBeenCalledExactlyOnceWith("refresh");
    expect(await awards.hasPermission("servers")).toBe(false);
    expect(emit).toHaveBeenLastCalledWith(expect.anything(), {
      action: "revoked",
      plugin: "awards",
      provider: "discord",
      permission: "servers",
      userId: 7,
    });
  });
  it("rotates expired tokens and drops definitively revoked credentials", async () => {
    const { exchange, connect, execute, refresh, context } = setup();
    exchange.mockResolvedValueOnce({ ...token, expiresAt: 1 });
    await connect();
    const client = integrationClient(context(), "forum");
    await client.execute("servers", "listGuilds", {});
    expect(refresh).toHaveBeenCalledWith("refresh");
    execute.mockRejectedValueOnce(new IntegrationAuthorizationError());
    await expect(
      client.execute("servers", "listGuilds", {}),
    ).rejects.toMatchObject({ status: 403 });
    expect(await client.hasPermission("servers")).toBe(false);
  });
});
