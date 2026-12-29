import type { Context } from "hono";

import { z } from "zod";

import type { VitNodeApiConfig } from "../vitnode.config";
import type { BaseBuildModuleReturn } from "./module";
import type { Route } from "./route";

import { coreRoleSettings } from "./core-role-settings";
import { getRoleSetting } from "./get-role-setting";
import { getUserRoleIds } from "./user-roles";

const envelope = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.number(), z.string()]).optional(),
  method: z.string(),
  params: z.record(z.string(), z.unknown()).optional(),
});

const invocation = z.object({
  name: z.string(),
  arguments: z
    .record(z.string(), z.union([z.string(), z.boolean(), z.number()]))
    .optional(),
});

/** Route restrictions can only narrow the role grant in AdminCP. */
function allowsRoute(
  memberships: readonly number[],
  optIn: Route["mcp"],
): boolean {
  if (!optIn) return false;

  return (
    optIn === true ||
    optIn.roles.some(
      id => Number.isSafeInteger(id) && id > 0 && memberships.includes(id),
    )
  );
}

interface Tool {
  path: string;
  entry: Route;
  name: string;
}

/** Only explicit, static, read-only routes. The model never chooses a target URL. */
export function mcpCatalog(plugins: VitNodeApiConfig["plugins"]): Tool[] {
  const tools: Tool[] = [];
  const names = new Set<string>();
  const walk = (parent: string, mod: BaseBuildModuleReturn) => {
    const prefix = parent + "/" + mod.name;
    for (const entry of mod.routes ?? []) {
      if (!entry.mcp) continue;
      const { method, path: suffix, request } = entry.route;
      const path = prefix + (suffix === "/" ? "" : suffix);
      if (
        method !== "get" ||
        request?.body ||
        request?.params ||
        !/^\/[\w@/-]+$/.test(path) ||
        path.includes("/admin/")
      ) {
        throw new Error("Unsupported MCP route " + method + " " + path);
      }
      const name = path.replace(/^\/@?/, "").replaceAll("/", ".");
      if (names.has(name) || name.length > 128)
        throw new Error("Invalid or duplicate MCP name " + name);
      names.add(name);
      tools.push({ path, name, entry });
    }
    for (const child of mod.modules ?? []) walk(prefix, child);
  };
  for (const plugin of plugins) {
    for (const mod of plugin.modules) walk("/" + plugin.pluginId, mod);
  }

  return tools;
}

/** Create a stateless JSON-RPC endpoint behind VitNode's existing session and rate limits. */
export function createMcpHandler(plugins: VitNodeApiConfig["plugins"]) {
  const catalog = mcpCatalog(plugins);

  return async (
    c: Context,
    dispatch: (request: Request) => Response | Promise<Response>,
  ) => {
    c.header("Cache-Control", "private, no-store");
    const url = new URL(c.req.url);
    const origin = c.req.header("origin");
    if (origin && origin !== url.origin) return c.body(null, 403);
    if (
      c.req.header("content-type")?.split(";")[0]?.trim() !== "application/json"
    ) {
      return c.body(null, 415);
    }

    const user = c.get("user");
    if (!user) return c.body(null, 401);
    // Never trust a client's previous tools/list. A revoked grant applies
    // even when a client reuses a tool name from a cached catalog.
    if (!(await getRoleSetting(c, coreRoleSettings.mcp.access, user))) {
      return c.body(null, 403);
    }
    const memberships = await getUserRoleIds(c, user);
    const tools = catalog.filter(t => allowsRoute(memberships, t.entry.mcp));
    const input = envelope.safeParse(await c.req.json().catch(() => null));
    if (!input.success) {
      return c.json(
        {
          jsonrpc: "2.0",
          id: null,
          error: { code: -32600, message: "Invalid request" },
        },
        400,
      );
    }
    const { method, params, id } = input.data;
    if (id === undefined) return c.body(null, 202);
    const ok = (result: object) => c.json({ jsonrpc: "2.0", id, result });
    const fail = (code: number, message: string) =>
      c.json({ jsonrpc: "2.0", id, error: { code, message } });
    if (method === "initialize") {
      return ok({
        protocolVersion: "2025-11-25",
        capabilities: { tools: {} },
        serverInfo: { name: "vitnode", version: "0.1.0" },
      });
    }
    if (method === "ping") return ok({});
    if (method === "tools/list") {
      return ok({
        tools: tools.map(({ name, entry }) => {
          const query = entry.route.request?.query;

          return {
            name,
            description: entry.route.description ?? entry.route.summary ?? name,
            annotations: { readOnlyHint: true },
            inputSchema: query
              ? z.toJSONSchema(query, { io: "input", unrepresentable: "any" })
              : { type: "object", properties: {}, additionalProperties: false },
          };
        }),
      });
    }
    if (method !== "tools/call") return fail(-32601, "Method not found");
    const parsed = invocation.safeParse(params);
    if (!parsed.success) return fail(-32602, "Invalid arguments");
    const tool = tools.find(t => t.name === parsed.data.name);
    if (!tool) return fail(-32602, "Unknown tool");

    const args = parsed.data.arguments ?? {};
    const schema = tool.entry.route.request?.query;
    if (!schema && Object.keys(args).length)
      return fail(-32602, "No arguments expected");
    url.pathname = url.pathname.slice(0, -4) + tool.path;
    url.search = "";
    for (const [key, value] of Object.entries(args))
      url.searchParams.set(key, String(value));
    if (url.href.length > 8192) return fail(-32602, "Query too large");

    const headers = new Headers();
    for (const key of ["cookie", "accept-language", "user-agent"]) {
      const value = c.req.header(key);
      if (value) headers.set(key, value);
    }
    // A real GET goes through global, route and plugin policies and the original Zod validator.
    const response = await dispatch(
      new Request(url, { headers, signal: c.req.raw.signal }),
    );
    if (
      !response.ok ||
      !response.headers.get("content-type")?.includes("application/json")
    ) {
      return ok({
        isError: true,
        content: [
          { type: "text", text: `Request failed (${response.status})` },
        ],
      });
    }
    const text = await response.text();
    if (text.length > 500_000) return fail(-32603, "Narrow the query");

    return ok({ content: [{ type: "text", text }] });
  };
}
