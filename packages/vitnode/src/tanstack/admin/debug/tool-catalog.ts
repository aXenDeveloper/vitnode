import { z } from "zod";

import type { ToolCatalogEntry } from "@/components/ui/tool-catalog";

const responseSchema = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.literal(1),
  result: z.object({
    tools: z.array(
      z.object({
        name: z.string(),
        description: z.string(),
        annotations: z.object({ readOnlyHint: z.literal(true) }),
        inputSchema: z.object({
          properties: z.record(z.string(), z.unknown()).optional(),
          required: z.array(z.string()).optional(),
        }),
      }),
    ),
  }),
});

// MCP lives at the API root, outside the plugin route registry. Its origin
// check requires this browser request to stay on the page's origin.
export async function discoverTools(
  signal: AbortSignal,
): Promise<"denied" | "unavailable" | ToolCatalogEntry[]> {
  const response = await fetch("/api/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    cache: "no-store",
    credentials: "same-origin",
    redirect: "error",
    signal,
  });

  if (response.status === 401 || response.status === 403) return "denied";
  if (response.status === 404) return "unavailable";
  if (!response.ok) throw new Error("MCP discovery failed");

  const { result } = responseSchema.parse(await response.json());

  // Keep schema examples, defaults and other arbitrary data out of query state.
  return result.tools.map(({ name, description, inputSchema }) => ({
    name,
    description,
    inputs: Object.keys(inputSchema.properties ?? {}).map(key => ({
      name: key,
      required: inputSchema.required?.includes(key) ?? false,
    })),
  }));
}
