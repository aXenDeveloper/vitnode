import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

import { resolveDocumentSecurityHeaders } from "../../tanstack/start/document-headers";
import { writeCloudflareHeaders } from "./cloudflare-headers";

const directory = async () => await mkdtemp(join(tmpdir(), "vitnode-headers-"));

it("merges Cloudflare defaults once and preserves the site's Markdown, cache and global rules", async ({
  onTestFinished,
}) => {
  const dir = await directory();
  onTestFinished(async () => await rm(dir, { recursive: true }));
  const file = join(dir, "_headers");
  const existing =
    "/_markdown/*\n  X-Robots-Tag: noindex\n/assets/*\n  Cache-Control: immutable\n/*\n  Referrer-Policy: no-referrer\n";
  await writeFile(file, existing);
  const headers = resolveDocumentSecurityHeaders({
    "Permissions-Policy": false,
    "Strict-Transport-Security": "max-age=300",
  });
  await writeCloudflareHeaders(dir, headers);
  const result = await readFile(file, "utf8");
  expect(result).toContain(existing.split("\n/*")[0]);
  expect(result).toContain("Referrer-Policy: no-referrer");
  expect(result).not.toContain("strict-origin");
  expect(result).not.toContain("permissions-policy");
  expect(result).toContain("strict-transport-security: max-age=300");
  expect(result).toContain("x-content-type-options: nosniff");
  await writeCloudflareHeaders(dir, headers);
  expect(await readFile(file, "utf8")).toBe(result);
});

it("creates a single rule without HSTS when no file exists", async ({
  onTestFinished,
}) => {
  const dir = await directory();
  onTestFinished(async () => await rm(dir, { recursive: true }));
  await writeCloudflareHeaders(dir, resolveDocumentSecurityHeaders());
  const result = await readFile(join(dir, "_headers"), "utf8");
  expect(result).toContain(
    "/*\n  content-security-policy: frame-ancestors 'self'",
  );
  expect(result).toContain(
    "permissions-policy: camera=(), microphone=(), geolocation=()",
  );
  expect(result).not.toContain("strict-transport-security");
});

it.for(["a\nX-Bad: 1", "x".repeat(2000)])(
  "rejects malformed or oversized Cloudflare header values",
  async (value, { onTestFinished }) => {
    const dir = await directory();
    onTestFinished(async () => await rm(dir, { recursive: true }));
    await expect(
      writeCloudflareHeaders(dir, { "permissions-policy": value }),
    ).rejects.toThrow("permissions-policy");
  },
);

it.for([
  ["/embed/*\n  X-Frame-Options: DENY", "x-frame-options"],
  [
    Array.from(
      { length: 100 },
      (_, index) => `/path-${String(index)}\n  X-Test: ok`,
    ).join("\n"),
    "100 Cloudflare",
  ],
] as const)(
  "rejects a conflicting or excess rule without changing the app's file",
  async ([value, error], { onTestFinished }) => {
    const dir = await directory();
    onTestFinished(async () => await rm(dir, { recursive: true }));
    const file = join(dir, "_headers");
    await writeFile(file, value);
    await expect(
      writeCloudflareHeaders(dir, resolveDocumentSecurityHeaders()),
    ).rejects.toThrow(error);
    expect(await readFile(file, "utf8")).toBe(value);
  },
);
