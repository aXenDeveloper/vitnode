import type { Context } from "hono";

import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";

import { core_role_settings } from "../database/role-settings";
import { core_users_secondary_roles } from "../database/users";
import { manifest } from "../manifest";
import { createMemoryDb } from "../tests/memory-db";
import { coreRoleSettings } from "./core-role-settings";
import { createMcpHandler } from "./mcp";
import { buildModule } from "./module";
import { buildApiPlugin } from "./plugin";
import { buildRoute } from "./route";

const setup = () => {
  const pluginId = "@example/news";
  const route = (path: string, mcp?: boolean | { roles: number[] }) =>
    buildRoute({
      pluginId,
      mcp,
      route: {
        method: "get",
        path,
        responses: { 200: { description: "OK" } },
      },
      handler: () => new Response(null),
    });
  const mod = buildModule({
    pluginId,
    name: "posts",
    routes: [
      route("/private"),
      route("/latest", true),
      route("/limited", { roles: [8] }),
    ],
  });
  const plugin = buildApiPlugin({
    manifest: { ...manifest, id: pluginId, version: "1.0.0" },
    modules: [mod],
  });

  const member = { id: 21, roleId: 2 };
  const { db } = createMemoryDb([
    [core_users_secondary_roles, [{ userId: member.id, roleId: 7 }]],
  ]);
  const handle = createMcpHandler([plugin]);
  const dispatch = vi.fn(() => Response.json({ posts: [] }));
  const app = new Hono();
  app.post("/api/mcp", async c => {
    c.set("db", db as unknown as Context["var"]["db"]);
    if (c.req.header("x-test-member")) {
      c.set("user", member as unknown as Context["var"]["user"]);
    }

    return await handle(c, dispatch);
  });

  const request = async (name?: string, signedIn = true) =>
    await app.request("/api/mcp", {
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        ...(name
          ? { method: "tools/call", params: { name } }
          : { method: "tools/list" }),
      }),
      headers: {
        "content-type": "application/json",
        ...(signedIn ? { "x-test-member": "1" } : {}),
      },
      method: "POST",
    });
  const grant = async (roleId: number) => {
    await db.insert(core_role_settings).values({
      key: coreRoleSettings.mcp.access.key,
      pluginId: manifest.id,
      roleId,
      value: true,
    });
  };

  return { db, dispatch, grant, request };
};

describe("MCP access", () => {
  it("denies guests, missing grants and unrelated roles", async () => {
    const { grant, request } = setup();
    expect((await request(undefined, false)).status).toBe(401);
    expect((await request()).status).toBe(403);
    await grant(9);
    expect((await request()).status).toBe(403);
  });

  it.each([2, 7])("checks role %i again after revocation", async roleId => {
    const { db, dispatch, grant, request } = setup();
    await grant(roleId);
    const latest = "example.news.posts.latest";
    const list = await request();
    expect(await list.json()).toMatchObject({
      result: { tools: [{ name: latest }] },
    });
    const restricted = await request("example.news.posts.limited");
    expect(await restricted.json()).toMatchObject({ error: { code: -32602 } });
    expect(dispatch).not.toHaveBeenCalled();
    expect((await request(latest)).status).toBe(200);
    expect(dispatch).toHaveBeenCalledTimes(1);

    // AdminCP removes the row when the switch returns to its default.
    await db.delete(core_role_settings);
    expect((await request(latest)).status).toBe(403);
    expect((await request()).status).toBe(403);
    expect(dispatch).toHaveBeenCalledTimes(1);
  });
});
