import { createHash } from "node:crypto";
import { expect, it } from "vitest";

import { secureStaticHtml } from "./static-csp";

const nonce = "n8W3K3jUWWcq/eozIT3IjQ==";
const marker = `<meta property="csp-nonce" content="${nonce}">`;
const hash = (source: string) =>
  createHash("sha256").update(source).digest("base64");

it("pins only renderer-authorized scripts before the first script, with browser line endings", () => {
  const script = `<script nonce="${nonce}">boot()\r\n</script>`;
  const html = `<html><head>${marker}${script}</head><body>${script}<script>unknown()</script><script nonce="wrong">other()</script></body></html>`;
  const page = secureStaticHtml(html, "/pl");
  expect(page).toContain(
    `<head><meta http-equiv="Content-Security-Policy" content="script-src 'sha256-${hash("boot()\n")}' 'strict-dynamic'; object-src 'none'; base-uri 'none'">${marker}`,
  );
  expect(page).not.toContain("'nonce-");
});

it.each([
  "",
  marker + marker,
  marker + "<script>unknown()</script>",
  marker + `<script nonce="${nonce}" src="/external.js"></script>`,
])("fails closed for missing trust or unsupported scripts (%s)", contents => {
  expect(() =>
    secureStaticHtml(`<html><head>${contents}</head></html>`, "/pricing"),
  ).toThrow("/pricing");
});
