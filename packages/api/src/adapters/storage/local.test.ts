import type { MiddlewareHandler } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, normalize } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { VitNodeAPI } from "@/config";
import { createMemoryDb } from "@/tests/memory-db";
import { buildApiConfig } from "@/vitnode.config";

import { LocalStorageAdapter } from "./local";

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "vitnode-local-storage-"));
  vi.spyOn(process, "cwd").mockReturnValue(root);
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(root, { force: true, recursive: true });
});

/** What a runtime's `serveStatic` does, as far as the adapter relies on it. */
const serveStatic =
  (options: {
    rewriteRequestPath: (path: string) => string;
    root: string;
  }): MiddlewareHandler =>
  async (c, next) => {
    const path = options.rewriteRequestPath(c.req.path);
    try {
      return c.body(
        readFileSync(join(root, options.root, normalize(path)), "utf8"),
        200,
        { "Content-Type": "image/svg+xml" },
      );
    } catch {
      return await next();
    }
  };

const appOf = (adapter: ReturnType<typeof LocalStorageAdapter>) => {
  const app = new OpenAPIHono().basePath("/api");
  VitNodeAPI({
    app,
    vitNodeApiConfig: buildApiConfig({
      dbProvider: createMemoryDb().db as never,
      metadata: { title: "Test" },
      plugins: [],
      storage: { adapter },
    }),
  });

  return app;
};

const upload = async (adapter: ReturnType<typeof LocalStorageAdapter>) => {
  await adapter.upload({
    body: Buffer.from("<svg/>"),
    contentType: "image/svg+xml",
    key: "2027/01/avatars/a.svg",
  });
};

describe("LocalStorageAdapter", () => {
  it("serves uploads, unable to run script, once it has a serveStatic", async () => {
    const adapter = LocalStorageAdapter({
      directory: "storage/uploads",
      serveStatic,
    });
    await upload(adapter);

    expect(
      readFileSync(join(root, "storage/uploads/2027/01/avatars/a.svg"), "utf8"),
    ).toBe("<svg/>");
    const response = await appOf(adapter).request(
      "/api/uploads/2027/01/avatars/a.svg",
    );
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("<svg/>");
    expect(response.headers.get("Content-Security-Policy")).toContain(
      "sandbox",
    );
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });

  it("mounts nothing without one", () => {
    expect(LocalStorageAdapter().static).toEqual({
      mountPath: "/uploads/*",
      root: "./public/uploads",
      stripPrefix: "/api/uploads",
    });
  });

  it.each([
    "storage",
    "./storage/",
    ".",
    "storage/private",
    "storage/private/a",
  ])("refuses to publish private files from %s", directory => {
    expect(() => LocalStorageAdapter({ directory })).toThrow(
      "would publish the private files",
    );
  });
});
