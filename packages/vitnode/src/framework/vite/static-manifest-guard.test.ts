import type { Nitro } from "nitro/types";
import type { ResolvedConfig } from "vite";

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  vitNodeStaticManifestGuard,
  vitNodeStaticManifestNitroGuard,
} from "./static-manifest-guard";

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { force: true, recursive: true });
  }
});

const appWith = (files: string[]) => {
  const root = mkdtempSync(join(tmpdir(), "vitnode-manifest-"));
  roots.push(root);
  mkdirSync(join(root, "public"));
  for (const file of files) writeFileSync(join(root, "public", file), "{}");

  return root;
};

const configure = (root: string) => {
  const warn = vi.fn();
  const plugin = vitNodeStaticManifestGuard({ appRoot: root });
  (plugin.configResolved as (config: ResolvedConfig) => void)({
    logger: { warn },
    publicDir: join(root, "public"),
  } as unknown as ResolvedConfig);

  return warn;
};

describe("vitNodeStaticManifestGuard", () => {
  it("warns while a static manifest would hide the runtime one", () => {
    const warn = configure(appWith(["site.webmanifest"]));

    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0]?.[0]).toContain("/site.webmanifest");
  });

  it("stays quiet without one", () => {
    expect(configure(appWith(["favicon.ico"]))).not.toHaveBeenCalled();
  });
});

describe("vitNodeStaticManifestNitroGuard", () => {
  const prepare = (publicAssets: Nitro["options"]["publicAssets"]) => {
    let buildBefore = () => undefined as unknown;
    const nitro = {
      hooks: {
        hook: (name: string, handler: () => unknown) => {
          if (name === "build:before") buildBefore = handler;
        },
      },
      options: { ignore: ["**/*.test.ts"], publicAssets, rootDir: "/app" },
    } as unknown as Nitro;
    void vitNodeStaticManifestNitroGuard.setup(nitro);
    buildBefore();

    return nitro.options.publicAssets;
  };

  it("leaves the root manifest out of every directory served at /", () => {
    const [publicDir, client, assets] = prepare([
      { baseURL: "/", dir: "public", maxAge: 0 },
      { dir: "/app/dist/client", fallthrough: true, maxAge: 0 },
      { baseURL: "/assets", dir: "/app/dist/client/assets", maxAge: 0 },
    ]);

    expect(publicDir?.ignore).toEqual([
      "**/*.test.ts",
      "/app/public/site.webmanifest",
    ]);
    expect(client?.ignore).toEqual([
      "**/*.test.ts",
      "/app/dist/client/site.webmanifest",
    ]);
    expect(assets?.ignore).toBeUndefined();
  });

  it("keeps a directory's own ignore list, or its lack of one", () => {
    const [own, none] = prepare([
      { dir: "/app/public", ignore: ["drafts/**"], maxAge: 0 },
      { dir: "/app/static", ignore: false, maxAge: 0 },
    ]);

    expect(own?.ignore).toEqual(["drafts/**", "/app/public/site.webmanifest"]);
    expect(none?.ignore).toEqual(["/app/static/site.webmanifest"]);
  });
});
