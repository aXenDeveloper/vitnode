import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { DOCUMENT_SECURITY_HEADERS } from "../../tanstack/start/document-headers";

/** Cloudflare joins matching values with commas. Never silently combine policies. */
export const writeCloudflareHeaders = async (
  dir: string,
  headers: Record<string, string>,
) => {
  const file = join(dir, "_headers");
  const current = existsSync(file) ? await readFile(file, "utf8") : "";
  const lines = current.split(/\r?\n/);
  const names = new Set([
    ...Object.keys(DOCUMENT_SECURITY_HEADERS),
    "strict-transport-security",
  ]);
  const rules = Object.entries(headers).filter(([name]) => names.has(name));
  const pending = new Map(rules);
  let path = "";
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("/") || trimmed.startsWith("https://"))
      path = trimmed;
    const name = /^\s*(?:!\s+)?([\w-]+)(?::|$)/.exec(line)?.[1]?.toLowerCase();
    if (!name || !pending.has(name)) continue;
    if (path !== "/*")
      throw new Error(
        `[VitNode] Scoped ${name} in _headers conflicts with the default. Set that header to false in documentSecurity.headers and manage it in _headers.`,
      );
    pending.delete(name);
  }
  if (!pending.size) return;
  const additions = Array.from(pending, ([name, value]) => {
    const line = `  ${name}: ${value}`;
    if (/[\r\n]/.test(value) || line.length > 2000)
      throw new Error(
        `[VitNode] Invalid Cloudflare _headers value for ${name}.`,
      );
    return line;
  });
  const wildcard = lines.findIndex(line => line.trim() === "/*");
  if (wildcard === -1) {
    const count = lines.filter(line =>
      /^(?:\/|https:\/\/)/.test(line.trim()),
    ).length;
    if (count >= 100)
      throw new Error(
        "[VitNode] No room for a security policy in the 100 Cloudflare _headers rules. Merge rules or provide a /* rule.",
      );
    lines.push("/*", ...additions, "");
  } else lines.splice(wildcard + 1, 0, ...additions);
  await writeFile(file, lines.join("\n"));
};
