import { execSync } from "node:child_process";
import { lookup } from "node:dns/promises";
import { URL } from "node:url";

function getProxy(): string | undefined {
  if (process.env.https_proxy) {
    return process.env.https_proxy;
  }

  try {
    const httpsProxy = execSync("npm config get https-proxy").toString().trim();

    return httpsProxy !== "null" ? httpsProxy : undefined;
  } catch {
    return undefined;
  }
}

export async function getOnline(): Promise<boolean> {
  try {
    await lookup("registry.yarnpkg.com");

    return true;
  } catch {
    // The DNS lookup failed, but we are still fine as long as a proxy has been set
    const proxy = getProxy();
    if (!proxy) {
      return false;
    }

    try {
      const { hostname } = new URL(proxy);
      if (!hostname) {
        return false;
      }

      await lookup(hostname);

      return true;
    } catch {
      return false;
    }
  }
}
