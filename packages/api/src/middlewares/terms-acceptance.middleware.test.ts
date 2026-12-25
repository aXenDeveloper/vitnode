import type { Context } from "hono";

import { Hono } from "hono";
import { describe, expect, it } from "vitest";

import {
  core_legal_acceptances,
  core_legal_documents,
  core_legal_versions,
} from "@/database/legal";
import { createMemoryDb } from "@/tests/memory-db";

import { termsAcceptanceGuard } from "./terms-acceptance.middleware";

const PAST = new Date("2026-01-01T00:00:00.000Z");
const FUTURE = new Date("2099-01-01T00:00:00.000Z");

const version = (
  id: number,
  action: "inform" | "require",
  effectiveAt = PAST,
) => ({
  action,
  announcedAt: PAST,
  defaultLanguageCode: "en",
  draftRevision: id,
  effectiveAt,
  id,
  kind: "terms",
  requestKey: `00000000-0000-4000-8000-00000000000${String(id)}`,
  translations: [],
  version: id,
});

const harness = ({
  accepted = [],
  admin = null,
  user = { id: 7 },
  versions = [version(1, "require")],
}: {
  accepted?: readonly number[];
  /** What the AdminCP session check leaves behind. */
  admin?: null | { user: { id: number } };
  user?: null | { id: number };
  versions?: readonly ReturnType<typeof version>[];
} = {}) => {
  const memory = createMemoryDb([
    [core_legal_documents, [{ kind: "terms", lastVersion: versions.length }]],
    [core_legal_versions, versions],
    [
      core_legal_acceptances,
      accepted.map(versionId => ({
        acceptedAt: PAST,
        languageCode: "en",
        source: "prompt",
        userId: 7,
        versionId,
      })),
    ],
  ]);
  const app = new Hono();
  app.use("*", async (c, next) => {
    c.set("db", memory.db as unknown as Context["var"]["db"]);
    c.set("user", user as Context["var"]["user"]);
    c.set("admin", admin as Context["var"]["admin"]);
    await next();
  });
  app.post("/forum/topics", termsAcceptanceGuard, c => c.json({ ok: true }));
  app.post("/admin/users", termsAcceptanceGuard, c => c.json({ ok: true }));

  return app;
};

describe("termsAcceptanceGuard", () => {
  it("answers 403 TERMS_ACCEPTANCE_REQUIRED with the version to accept", async () => {
    const res = await harness({
      accepted: [1],
      versions: [version(1, "require"), version(2, "require")],
    }).request("/forum/topics", { method: "POST" });

    expect(res.status).toBe(403);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      code: "TERMS_ACCEPTANCE_REQUIRED",
      effectiveVersion: 2,
    });
  });

  it.each([
    ["a guest", { user: null }, "/forum/topics"],
    [
      "a member who accepted the required version",
      { accepted: [1] },
      "/forum/topics",
    ],
    [
      "a member behind only on an informational version",
      {
        accepted: [1],
        versions: [version(1, "require"), version(2, "inform")],
      },
      "/forum/topics",
    ],
    [
      "a site whose only Terms version is still upcoming",
      { versions: [version(1, "require", FUTURE)] },
      "/forum/topics",
    ],
    ["an AdminCP request", { admin: { user: { id: 7 } } }, "/admin/users"],
  ] as const)("lets %s through", async (_label, options, path) => {
    const res = await harness(options).request(path, { method: "POST" });

    expect(res.status).toBe(200);
  });
});
