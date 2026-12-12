import { describe, expect, it } from "vitest";

import { checkWebhookUrl } from "./url";

const resolvesTo =
  (...addresses: string[]) =>
  async () =>
    await Promise.resolve(addresses);

describe("checkWebhookUrl", () => {
  it.each([
    ["https://127.0.0.1/hook"],
    ["https://10.1.2.3/hook"],
    ["https://172.16.0.1/hook"],
    ["https://192.168.1.1/hook"],
    ["https://169.254.169.254/latest/meta-data"],
    ["https://100.64.0.1/hook"],
    ["https://[::1]/hook"],
    ["https://[fc00::1]/hook"],
    ["https://[fe80::1]/hook"],
    ["https://[::ffff:127.0.0.1]/hook"],
    ["https://localhost/hook"],
    ["https://api.localhost/hook"],
    ["https://intranet/hook"],
  ])("refuses %s", async url => {
    await expect(
      checkWebhookUrl(url, { resolveHost: resolvesTo("93.184.216.34") }),
    ).resolves.toBe("private_address");
  });

  it("refuses a public name that resolves to a private address", async () => {
    await expect(
      checkWebhookUrl("https://hooks.example.com/x", {
        resolveHost: resolvesTo("93.184.216.34", "10.0.0.5"),
      }),
    ).resolves.toBe("private_address");
  });

  it("accepts a public name that resolves only to public addresses", async () => {
    await expect(
      checkWebhookUrl("https://hooks.example.com/x", {
        resolveHost: resolvesTo("93.184.216.34"),
      }),
    ).resolves.toBeNull();
  });

  it("refuses http when it is not allowed, and other protocols always", async () => {
    const resolveHost = resolvesTo("93.184.216.34");

    await expect(
      checkWebhookUrl("http://hooks.example.com/x", {
        allowHttp: false,
        resolveHost,
      }),
    ).resolves.toBe("insecure_protocol");
    await expect(
      checkWebhookUrl("ftp://hooks.example.com/x", { resolveHost }),
    ).resolves.toBe("invalid_url");
    await expect(
      checkWebhookUrl("https://user:pass@hooks.example.com/x", {
        resolveHost,
      }),
    ).resolves.toBe("invalid_url");
  });

  it("reports a name that does not resolve", async () => {
    await expect(
      checkWebhookUrl("https://missing.example.com/x", {
        resolveHost: async () => await Promise.reject(new Error("ENOTFOUND")),
      }),
    ).resolves.toBe("dns_failed");
  });
});
