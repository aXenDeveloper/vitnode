#!/usr/bin/env node
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline";

const endpoint = new URL(
  process.env.VITNODE_MCP_URL ?? "http://127.0.0.1:8000/api/mcp",
);
if (
  !["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname) ||
  !["http:", "https:"].includes(endpoint.protocol) ||
  endpoint.username ||
  endpoint.password ||
  endpoint.search ||
  endpoint.hash ||
  endpoint.pathname !== "/api/mcp"
) {
  throw new Error("Point VITNODE_MCP_URL at a loopback /api/mcp endpoint.");
}
const cookie = process.env.VITNODE_MCP_COOKIE;
if (!cookie) throw new Error("Missing local development member cookie.");

for await (const line of createInterface({
  input: stdin,
  crlfDelay: Infinity,
})) {
  let id;
  try {
    const message = JSON.parse(line);
    if (!Object.hasOwn(message, "id")) continue;
    id = message.id;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie,
        origin: endpoint.origin,
      },
      redirect: "error",
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error("Request rejected");
    stdout.write(JSON.stringify(await response.json()) + "\n");
  } catch {
    stdout.write(
      JSON.stringify({
        jsonrpc: "2.0",
        id: id ?? null,
        error: {
          code: -32603,
          message:
            "Local VitNode MCP request failed. Check the session and role.",
        },
      }) + "\n",
    );
  }
}
